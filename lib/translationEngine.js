/**
 * translationEngine.js
 *
 * No-reload, client-side translation engine.
 *
 * How it works:
 *  1. Walk the DOM and collect every visible text node.
 *  2. Store the original English text in a WeakMap keyed on the text node.
 *  3. Batch-translate via the Google Translate free gtx endpoint.
 *  4. Cache results in localStorage — second click / next page is instant.
 *  5. To go back to English, restore from the WeakMap — no API call needed.
 *
 * Page-change persistence:
 *  TranslationProvider (in ClientLayout) calls retranslate() after every
 *  route change so freshly rendered pages get translated immediately.
 */

const STORAGE_KEY = 'rtm_translation_cache_v1';
const LANG_KEY    = 'rtm_language';

// ─── Persistent cache (localStorage) ─────────────────────────────────────────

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
  } catch { /* quota exceeded — skip */ }
}

// ─── TranslationEngine ───────────────────────────────────────────────────────

class TranslationEngine {
  constructor() {
    /**
     * WeakMap<Text, string>
     * Maps every text node we have ever visited → its original English string.
     * WeakMap keeps memory clean: when React discards a node the entry GC's.
     */
    this.originalMap = new WeakMap();

    /** Currently active language code, e.g. 'hi', 'fr', 'en'. */
    this.currentLang = 'en';

    /**
     * Semaphore to prevent two concurrent full-page translations.
     * retranslate() bypasses this so navigation never blocks.
     */
    this.busy = false;
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  getLanguage() {
    return this.currentLang;
  }

  /**
   * User-initiated language change (called from useTranslation).
   * Skipped if engine is already busy.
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

  /**
   * Called by TranslationProvider on every route change.
   * Re-translates the new page DOM without changing currentLang.
   * Always runs (ignores busy flag) because page navigation resets the DOM.
   */
  async retranslate(langCode) {
    if (langCode === 'en') return;

    // Force currentLang so _translateDOM doesn't short-circuit.
    // We set it back after regardless so the state stays consistent.
    const prev = this.currentLang;
    this.currentLang = 'en'; // trick: makes _translateDOM think we're at English

    this.busy = true;
    try {
      await this._translateDOM(langCode, null);
      this.currentLang = langCode;
      localStorage.setItem(LANG_KEY, langCode);
    } catch (err) {
      this.currentLang = prev;
      console.error('retranslate error:', err);
    } finally {
      this.busy = false;
    }

    // Also watch for content that loads asynchronously after navigation
    // (e.g. product data fetched from the API after the page mounts).
    this._watchLateContent(langCode);
  }

  /**
   * After a route change, some content loads asynchronously (product names,
   * descriptions fetched from the API). We watch for DOM mutations for a
   * short window and translate any new text nodes that appear.
   */
  _watchLateContent(langCode) {
    if (this._lateObserver) {
      this._lateObserver.disconnect();
      clearTimeout(this._lateObserverTimer);
    }

    let scheduled = false;
    this._lateObserver = new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      // Debounce: wait 300ms after last mutation then translate new nodes.
      setTimeout(async () => {
        scheduled = false;
        const saved = localStorage.getItem(LANG_KEY) || 'en';
        if (saved === 'en') return;
        await this._translateDOM(saved, null);
      }, 300);
    });

    this._lateObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });

    // Stop watching after 8 seconds — page should be fully loaded by then.
    this._lateObserverTimer = setTimeout(() => {
      if (this._lateObserver) this._lateObserver.disconnect();
    }, 8000);
  }

  // ── DOM helpers ────────────────────────────────────────────────────────────

  _collectTextNodes() {
    const nodes = [];
    const skipTags = new Set([
      'SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'TEXTAREA', 'INPUT', 'SELECT',
    ]);
    const skipAttrs = ['notranslate', 'no-translate'];

    const walk = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent.trim();
        if (!text || text.length < 2) return;

        let el = node.parentElement;
        while (el) {
          if (skipTags.has(el.tagName)) return;
          if (el.getAttribute('translate') === 'no') return;
          const cls = el.className || '';
          if (typeof cls === 'string' && skipAttrs.some(a => cls.includes(a))) return;
          el = el.parentElement;
        }

        nodes.push(node);
        return;
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        if (skipTags.has(node.tagName)) return;
        node.childNodes.forEach(walk);
      }
    };

    if (typeof document !== 'undefined' && document.body) {
      walk(document.body);
    }
    return nodes;
  }

  _restoreEnglish() {
    this._collectTextNodes().forEach(node => {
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
    if (!cache[langCode]) cache[langCode] = {};
    const langCache = cache[langCode];

    const toFetch = [];
    const cached  = [];

    nodes.forEach(node => {
      // Record original English text the first time we see this node.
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

    // Apply cached translations instantly (no network round-trip).
    cached.forEach(({ node, translation }) => {
      node.textContent = translation;
    });

    if (toFetch.length === 0) {
      onProgress && onProgress(100);
      return;
    }

    // Fetch uncached texts in batches of 40.
    const BATCH = 40;
    let done = 0;

    for (let i = 0; i < toFetch.length; i += BATCH) {
      const batch        = toFetch.slice(i, i + BATCH);
      const texts        = batch.map(b => b.text);
      const translations = await this._fetchTranslations(texts, langCode);

      batch.forEach(({ node, text }, idx) => {
        const translated = translations[idx];
        if (translated && translated !== text) {
          node.textContent   = translated;
          langCache[text]    = translated;
        }
      });

      done += batch.length;
      onProgress && onProgress(Math.round((done / toFetch.length) * 100));

      // Yield to browser between batches so the UI doesn't freeze.
      await _tick(30);
    }

    saveCache(cache);
  }

  // ── API ───────────────────────────────────────────────────────────────────

  async _fetchTranslations(texts, targetLang) {
    const SEP    = ' ||| ';
    const joined = texts.join(SEP);

    try {
      const url =
        `https://translate.googleapis.com/translate_a/single` +
        `?client=gtx&sl=en&tl=${encodeURIComponent(targetLang)}&dt=t` +
        `&q=${encodeURIComponent(joined)}`;

      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const data = await res.json();
      const translatedJoined = (data[0] || []).map(pair => pair[0]).join('');
      const parts = translatedJoined.split(SEP.trim());

      if (parts.length === texts.length) {
        return parts.map(p => p.trim());
      }
      // Length mismatch → fall through to per-string
    } catch (err) {
      console.warn('⚠️ Batch translate failed:', err.message);
    }

    return Promise.all(texts.map(t => this._fetchOne(t, targetLang)));
  }

  async _fetchOne(text, targetLang) {
    try {
      const url =
        `https://translate.googleapis.com/translate_a/single` +
        `?client=gtx&sl=en&tl=${encodeURIComponent(targetLang)}&dt=t` +
        `&q=${encodeURIComponent(text)}`;

      const res  = await fetch(url);
      if (!res.ok) return text;
      const data = await res.json();
      return (data[0] || []).map(pair => pair[0]).join('').trim() || text;
    } catch {
      return text;
    }
  }
}

// ─── Helper ───────────────────────────────────────────────────────────────────

function _tick(ms = 0) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ─── Singleton ────────────────────────────────────────────────────────────────

export const translationEngine = new TranslationEngine();

// On first load: clean up leftover Google Translate cookies/keys so they
// never trigger a stale reload from the old implementation.
if (typeof window !== 'undefined') {
  try {
    ['googtrans', 'selectedLanguage', 'translationMethod'].forEach(
      k => localStorage.removeItem(k)
    );
    const exp = 'expires=Thu, 01 Jan 1970 00:00:00 GMT';
    const h   = window.location.hostname;
    document.cookie = `googtrans=; path=/; ${exp}`;
    document.cookie = `googtrans=; path=/; domain=${h}; ${exp}`;
    document.cookie = `googtrans=; path=/; domain=.${h.replace(/^www\./, '')}; ${exp}`;
  } catch { /* ignore */ }
}
