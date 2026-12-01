/**
 * translationEngine.js
 *
 * No-reload, client-side translation engine.
 *
 * How it works:
 *  1. Walk the DOM and collect every visible text node.
 *  2. Store the original English text in a WeakMap keyed on the text node.
 *  3. Batch-translate via the Google Translate free endpoint (gtx client).
 *  4. Cache results in localStorage so the second click is instant.
 *  5. To go back to English, restore from the WeakMap — no API call needed.
 */

const STORAGE_KEY = 'rtm_translation_cache_v1';
const LANG_KEY    = 'rtm_language';

// ─── Persistent cache (localStorage) ────────────────────────────────────────

function loadCache() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveCache(cache) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // quota exceeded — just skip saving
  }
}

// ─── Translation Engine class ────────────────────────────────────────────────

class TranslationEngine {
  constructor() {
    /** @type {WeakMap<Text, string>} maps every translated text node → original English */
    this.originalMap = new WeakMap();
    this.currentLang = 'en';
    this.busy = false;
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  /** Returns the currently active language code. */
  getLanguage() {
    return this.currentLang;
  }

  /**
   * Switch to a language.
   * @param {string} langCode  e.g. 'hi', 'fr', 'en'
   * @param {(progress: number) => void} [onProgress]  0–100
   */
  async setLanguage(langCode, onProgress) {
    if (this.busy) return;
    if (langCode === this.currentLang) return;

    this.busy = true;
    try {
      if (langCode === 'en') {
        this._restoreEnglish();
      } else {
        await this._translateDOM(langCode, onProgress);
      }
      this.currentLang = langCode;
      localStorage.setItem(LANG_KEY, langCode);
    } finally {
      this.busy = false;
    }
  }

  // ── DOM helpers ────────────────────────────────────────────────────────────

  /**
   * Collect all translatable text nodes from document.body.
   * @returns {Text[]}
   */
  _collectTextNodes() {
    const nodes = [];
    const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'TEXTAREA', 'INPUT', 'SELECT']);
    const skipAttrs = ['notranslate', 'no-translate'];

    const walk = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent.trim();
        if (!text || text.length < 2) return;

        // Check ancestor skip conditions
        let el = node.parentElement;
        while (el) {
          if (skipTags.has(el.tagName)) return;
          if (el.hasAttribute('translate') && el.getAttribute('translate') === 'no') return;
          const cls = el.className || '';
          if (typeof cls === 'string' && skipAttrs.some(a => cls.includes(a))) return;
          el = el.parentElement;
        }

        nodes.push(node);
        return;
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = node.tagName;
        if (skipTags.has(tag)) return;
        node.childNodes.forEach(walk);
      }
    };

    walk(document.body);
    return nodes;
  }

  /** Restore all nodes to their original English text. */
  _restoreEnglish() {
    // We walk the same nodes again; for any node that has an entry in
    // originalMap, restore it.
    const nodes = this._collectTextNodes();
    nodes.forEach(node => {
      if (this.originalMap.has(node)) {
        node.textContent = this.originalMap.get(node);
      }
    });
  }

  // ── Translation logic ──────────────────────────────────────────────────────

  async _translateDOM(langCode, onProgress) {
    const nodes = this._collectTextNodes();
    if (nodes.length === 0) return;

    const cache = loadCache();
    const cacheKey = langCode;
    if (!cache[cacheKey]) cache[cacheKey] = {};
    const langCache = cache[cacheKey];

    // Separate nodes that are already cached from those that need API calls.
    const toFetch  = [];  // { node, text }
    const cached   = [];  // { node, text, translation }

    nodes.forEach(node => {
      // Always store original before first translation
      if (!this.originalMap.has(node)) {
        this.originalMap.set(node, node.textContent);
      }

      const original = this.originalMap.get(node);
      if (langCache[original]) {
        cached.push({ node, translation: langCache[original] });
      } else {
        toFetch.push({ node, text: original });
      }
    });

    // Apply cached translations immediately (instant).
    cached.forEach(({ node, translation }) => {
      node.textContent = translation;
    });

    if (toFetch.length === 0) {
      onProgress && onProgress(100);
      return;
    }

    // Translate uncached items in batches of 40 strings.
    const BATCH = 40;
    let done = 0;

    for (let i = 0; i < toFetch.length; i += BATCH) {
      const batch = toFetch.slice(i, i + BATCH);
      const texts  = batch.map(b => b.text);

      const translations = await this._fetchTranslations(texts, langCode);

      batch.forEach(({ node, text }, idx) => {
        const translated = translations[idx];
        if (translated && translated !== text) {
          node.textContent = translated;
          langCache[text]  = translated;   // cache for next time
        }
      });

      done += batch.length;
      onProgress && onProgress(Math.round((done / toFetch.length) * 100));

      // Tiny yield so the browser can repaint between batches.
      await _tick(30);
    }

    saveCache(cache);
  }

  // ── API call ───────────────────────────────────────────────────────────────

  /**
   * Translate an array of strings via Google's free gtx endpoint.
   * Falls back to per-string calls if the joined request fails.
   *
   * @param {string[]} texts
   * @param {string}   targetLang
   * @returns {Promise<string[]>}
   */
  async _fetchTranslations(texts, targetLang) {
    // Join with an unlikely separator so we can split afterwards.
    const SEP = ' ||| ';
    const joined = texts.join(SEP);

    try {
      const url =
        `https://translate.googleapis.com/translate_a/single` +
        `?client=gtx&sl=en&tl=${encodeURIComponent(targetLang)}&dt=t` +
        `&q=${encodeURIComponent(joined)}`;

      const res  = await fetch(url, { cache: 'force-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = await res.json();

      // data[0] is an array of [translated_chunk, original_chunk] pairs.
      const translatedJoined = (data[0] || []).map(pair => pair[0]).join('');
      const parts = translatedJoined.split(SEP.trim());

      // If the split count matches, great.
      if (parts.length === texts.length) {
        return parts.map(p => p.trim());
      }

      // Count mismatch — fallback to per-string
    } catch (err) {
      console.warn('⚠️ Batch translation failed, trying one-by-one:', err.message);
    }

    // Per-string fallback
    return Promise.all(texts.map(t => this._fetchOne(t, targetLang)));
  }

  async _fetchOne(text, targetLang) {
    try {
      const url =
        `https://translate.googleapis.com/translate_a/single` +
        `?client=gtx&sl=en&tl=${encodeURIComponent(targetLang)}&dt=t` +
        `&q=${encodeURIComponent(text)}`;

      const res  = await fetch(url, { cache: 'force-cache' });
      if (!res.ok) return text;

      const data = await res.json();
      return (data[0] || []).map(pair => pair[0]).join('').trim() || text;
    } catch {
      return text;
    }
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function _tick(ms = 0) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─── Singleton export ─────────────────────────────────────────────────────────

export const translationEngine = new TranslationEngine();

// Clean up old Google Translate cookies/localStorage on first load so they
// don't cause the page to request a reload on the next navigation.
if (typeof window !== 'undefined') {
  try {
    ['googtrans', 'selectedLanguage', 'translationMethod'].forEach(k => localStorage.removeItem(k));
    // Clear googtrans cookies across all domain variations
    const expiry = 'expires=Thu, 01 Jan 1970 00:00:00 GMT';
    const h = window.location.hostname;
    document.cookie = `googtrans=; path=/; ${expiry}`;
    document.cookie = `googtrans=; path=/; domain=${h}; ${expiry}`;
    document.cookie = `googtrans=; path=/; domain=.${h.replace(/^www\./, '')}; ${expiry}`;
  } catch { /* ignore */ }
}
