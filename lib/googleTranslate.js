// Google Translate Widget integration for automatic website translation

class GoogleTranslateService {
  constructor() {
    this.isInitialized = false;
    this.currentLanguage = 'en';
    this.isTranslating = false;
    this.translateElement = null;
  }

  // Initialize Google Translate Widget
  async initialize() {
    return new Promise((resolve) => {
      if (this.isInitialized) {
        console.log('✅ Google Translate already initialized');
        resolve(true);
        return;
      }

      console.log('🚀 Initializing Google Translate...');

      // Create global callback function
      window.googleTranslateElementInit = () => {
        try {
          console.log('🔧 Creating Google Translate Element...');
          
          // Store reference to the translate element
          this.translateElement = new window.google.translate.TranslateElement({
            pageLanguage: 'en',
            layout: window.google.translate.TranslateElement.InlineLayout.SIMPLE,
            autoDisplay: false,
            multilanguagePage: true
          }, 'google_translate_element');
          
          // Mark as initialized immediately since we have the API
          this.isInitialized = true;
          this.hideGoogleUI();
          console.log('✅ Google Translate initialized successfully');
          resolve(true);
          
        } catch (error) {
          console.error('❌ Error initializing Google Translate:', error);
          resolve(false);
        }
      };

      // Load Google Translate script
      if (!document.querySelector('script[src*="translate.google.com"]')) {
        console.log('📥 Loading Google Translate script...');
        const script = document.createElement('script');
        script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
        script.async = true;
        script.onerror = () => {
          console.error('❌ Failed to load Google Translate script');
          resolve(false);
        };
        document.head.appendChild(script);
      } else {
        console.log('📜 Google Translate script already loaded');
        // Script already loaded, just initialize
        if (window.google && window.google.translate) {
          window.googleTranslateElementInit();
        } else {
          // Wait for script to load
          setTimeout(() => {
            if (window.google && window.google.translate) {
              window.googleTranslateElementInit();
            } else {
              console.error('❌ Google Translate API not available after timeout');
              resolve(false);
            }
          }, 2000);
        }
      }
    });
  }

  // Change language using direct API calls instead of select element
  changeLanguage(targetLanguage) {
    return new Promise((resolve) => {
      if (!this.isInitialized) {
        console.warn('⚠️ Google Translate not initialized');
        resolve(false);
        return;
      }

      try {
        // If already in target language, resolve immediately
        if (this.currentLanguage === targetLanguage) {
          console.log(`✅ Already in ${targetLanguage} language`);
          resolve(true);
          return;
        }

        this.isTranslating = true;
        console.log(`🌐 Changing language to: ${targetLanguage}`);

        const targetGoogtrans = targetLanguage === 'en' ? '' : `/en/${targetLanguage}`;

        // Always use cookie + reload method — the select-element synthetic event
        // approach is unreliable because Google Translate's widget ignores
        // programmatically dispatched events after the first translation.
        console.log('🍪 Using cookie + reload method');

        // Set cookies for both root domain and current hostname so Google
        // Translate picks them up regardless of subdomain configuration.
        const hostname = window.location.hostname;
        const rootDomain = hostname.replace(/^www\./, '');

        if (targetLanguage === 'en') {
          // Clear translation cookies to restore English
          document.cookie = `googtrans=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; domain=${hostname}`;
          document.cookie = `googtrans=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; domain=.${rootDomain}`;
          document.cookie = `googtrans=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
          localStorage.removeItem('googtrans');
        } else {
          document.cookie = `googtrans=${targetGoogtrans}; path=/; domain=${hostname}`;
          document.cookie = `googtrans=${targetGoogtrans}; path=/; domain=.${rootDomain}`;
          document.cookie = `googtrans=${targetGoogtrans}; path=/`;
          localStorage.setItem('googtrans', targetGoogtrans);
        }

        localStorage.setItem('selectedLanguage', targetLanguage);
        this.currentLanguage = targetLanguage;

        // Set a flag so the mount effect knows this is a translation reload
        // (not a fresh page load) and skips auto-applying the saved language again.
        sessionStorage.setItem('translationReload', 'true');

        // Reload the page to apply the new translation.
        setTimeout(() => {
          console.log('🔄 Reloading page to apply translation...');
          window.location.reload();
        }, 300);

        // Resolve after scheduling the reload (page will not reach this in practice).
        setTimeout(() => {
          this.isTranslating = false;
          resolve(true);
        }, 800);

      } catch (error) {
        console.error('❌ Error changing language:', error);
        this.isTranslating = false;
        resolve(false);
      }
    });
  }

  // Get current language
  getCurrentLanguage() {
    // Check cookie first
    const cookies = document.cookie.split(';');
    for (let cookie of cookies) {
      const [name, value] = cookie.trim().split('=');
      if (name === 'googtrans') {
        const match = value.match(/\/en\/(.+)/);
        if (match) return match[1];
      }
    }
    
    // Fallback to localStorage
    const googtrans = localStorage.getItem('googtrans');
    if (googtrans) {
      const match = googtrans.match(/\/en\/(.+)/);
      return match ? match[1] : 'en';
    }
    return localStorage.getItem('selectedLanguage') || 'en';
  }

  // Check if currently translating
  isCurrentlyTranslating() {
    return this.isTranslating;
  }

  // Check if Google Translate is ready for language changes
  isReady() {
    return this.isInitialized && !!(window.google && window.google.translate);
  }

  // Wait for Google Translate to be ready
  async waitForReady(maxWaitTime = 10000) {
    const startTime = Date.now();
    
    while (!this.isReady() && (Date.now() - startTime) < maxWaitTime) {
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    
    return this.isReady();
  }

  // Hide Google Translate default UI
  hideGoogleUI() {
    // Add CSS to hide Google's UI elements
    const style = document.createElement('style');
    style.innerHTML = `
      .goog-te-banner-frame,
      .goog-te-menu-frame {
        display: none !important;
      }
      
      .goog-te-combo {
        display: none !important;
      }
      
      body {
        top: 0 !important;
      }
      
      #google_translate_element {
        display: none !important;
      }
      
      .skiptranslate {
        display: none !important;
      }
      
      .goog-tooltip {
        display: none !important;
      }
      
      .goog-tooltip:hover {
        display: none !important;
      }
      
      .goog-text-highlight {
        background-color: transparent !important;
        box-shadow: none !important;
      }
      
      .goog-te-spinner-pos {
        display: none !important;
      }
      
      .goog-te-spinner {
        display: none !important;
      }
      
      /* Hide the Google Translate frame */
      iframe[src*="translate.google.com"] {
        display: none !important;
      }
    `;
    
    if (!document.querySelector('#google-translate-styles')) {
      style.id = 'google-translate-styles';
      document.head.appendChild(style);
    }
  }

  // Reset to English
  resetToEnglish() {
    return this.changeLanguage('en');
  }

  // Get all languages from the native Google Translate select element
  getAvailableLanguages() {
    if (typeof window === 'undefined') return [];
    const selectElement = document.querySelector('.goog-te-combo');
    if (!selectElement) {
      return [];
    }

    const options = Array.from(selectElement.options);
    return options
      .map(option => ({
        code: option.value,
        name: option.text,
        flag: this.getFlagUrl(option.value)
      }))
      .filter(lang => lang.code !== ''); // Filter out empty default option
  }

  getFlagUrl(langCode) {
    const customMappings = {
      en: 'us', hi: 'in', zh: 'cn', ar: 'sa', ja: 'jp', ko: 'kr', he: 'il',
      el: 'gr', uk: 'ua', vi: 'vn', fa: 'ir', ur: 'pk', bn: 'bd', pa: 'in',
      te: 'in', ta: 'in', gu: 'in', mr: 'in', sq: 'al', hy: 'am', az: 'az',
      eu: 'es', be: 'by', bs: 'ba', ca: 'es', hr: 'hr', cs: 'cz', da: 'dk',
      et: 'ee', gl: 'es', ka: 'ge', hu: 'hu', is: 'is', ga: 'ie', lv: 'lv',
      lt: 'lt', mk: 'mk', ms: 'my', mt: 'mt', sr: 'rs', sk: 'sk', sl: 'si',
      sw: 'ke', cy: 'gb', yi: 'il'
    };
    const countryCode = customMappings[langCode] || langCode;
    return `https://flagcdn.com/w20/${countryCode.toLowerCase()}.png`;
  }
}

export const googleTranslateService = new GoogleTranslateService();