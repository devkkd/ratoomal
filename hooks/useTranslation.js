"use client";
import { useState, useCallback, useEffect, useRef } from 'react';
import { translationEngine } from '@/lib/translationEngine';

const DEFAULT_LANGUAGES = [
  { code: 'en', name: 'English',          flag: 'https://flagcdn.com/w20/us.png' },
  { code: 'hi', name: 'हिन्दी',            flag: 'https://flagcdn.com/w20/in.png' },
  { code: 'es', name: 'Español',          flag: 'https://flagcdn.com/w20/es.png' },
  { code: 'fr', name: 'Français',         flag: 'https://flagcdn.com/w20/fr.png' },
  { code: 'de', name: 'Deutsch',          flag: 'https://flagcdn.com/w20/de.png' },
  { code: 'zh', name: '中文',              flag: 'https://flagcdn.com/w20/cn.png' },
  { code: 'ar', name: 'العربية',           flag: 'https://flagcdn.com/w20/sa.png' },
  { code: 'ja', name: '日本語',             flag: 'https://flagcdn.com/w20/jp.png' },
  { code: 'ko', name: '한국어',             flag: 'https://flagcdn.com/w20/kr.png' },
  { code: 'pt', name: 'Português',        flag: 'https://flagcdn.com/w20/pt.png' },
  { code: 'ru', name: 'Русский',          flag: 'https://flagcdn.com/w20/ru.png' },
  { code: 'it', name: 'Italiano',         flag: 'https://flagcdn.com/w20/it.png' },
  { code: 'nl', name: 'Nederlands',       flag: 'https://flagcdn.com/w20/nl.png' },
  { code: 'tr', name: 'Türkçe',           flag: 'https://flagcdn.com/w20/tr.png' },
  { code: 'vi', name: 'Tiếng Việt',       flag: 'https://flagcdn.com/w20/vn.png' },
  { code: 'th', name: 'ไทย',              flag: 'https://flagcdn.com/w20/th.png' },
  { code: 'id', name: 'Bahasa Indonesia', flag: 'https://flagcdn.com/w20/id.png' },
];

export const useTranslation = () => {
  const [currentLanguage, setCurrentLanguage] = useState(() => {
    // Read saved language synchronously so the initial render shows correct flag/name.
    if (typeof window !== 'undefined') {
      return localStorage.getItem('rtm_language') || 'en';
    }
    return 'en';
  });
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress]   = useState(0);
  const initialized = useRef(false);

  // On first mount: if a non-English language was saved, translate the current page.
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    const saved = localStorage.getItem('rtm_language') || 'en';
    if (saved !== 'en') {
      // Let the page render in English first, then translate.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          _applyTranslation(saved);
        });
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Internal helper shared by setLanguage and the mount effect.
  const _applyTranslation = useCallback(async (langCode) => {
    setIsLoading(true);
    setProgress(0);
    await translationEngine.setLanguage(langCode, pct => setProgress(pct));
    setCurrentLanguage(translationEngine.getLanguage());
    setIsLoading(false);
    setProgress(100);
  }, []);

  const changeLanguage = useCallback(async (langCode) => {
    if (langCode === translationEngine.getLanguage()) return;
    await _applyTranslation(langCode);
  }, [_applyTranslation]);

  const getCurrentLanguageInfo = useCallback(() => {
    return DEFAULT_LANGUAGES.find(l => l.code === currentLanguage) || DEFAULT_LANGUAGES[0];
  }, [currentLanguage]);

  const isRTL = useCallback(() => {
    return ['ar', 'he', 'fa', 'ur'].includes(currentLanguage);
  }, [currentLanguage]);

  return {
    currentLanguage,
    languages: DEFAULT_LANGUAGES,
    isLoading,
    progress,
    changeLanguage,
    getCurrentLanguageInfo,
    isRTL,
  };
};
