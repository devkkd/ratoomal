"use client";
import { useState, useCallback, useEffect, useRef } from 'react';
import { translationEngine } from '@/lib/translationEngine';

// All supported languages
const DEFAULT_LANGUAGES = [
  { code: 'en', name: 'English',           flag: 'https://flagcdn.com/w20/us.png' },
  { code: 'hi', name: 'हिन्दी',             flag: 'https://flagcdn.com/w20/in.png' },
  { code: 'es', name: 'Español',           flag: 'https://flagcdn.com/w20/es.png' },
  { code: 'fr', name: 'Français',          flag: 'https://flagcdn.com/w20/fr.png' },
  { code: 'de', name: 'Deutsch',           flag: 'https://flagcdn.com/w20/de.png' },
  { code: 'zh', name: '中文',               flag: 'https://flagcdn.com/w20/cn.png' },
  { code: 'ar', name: 'العربية',            flag: 'https://flagcdn.com/w20/sa.png' },
  { code: 'ja', name: '日本語',              flag: 'https://flagcdn.com/w20/jp.png' },
  { code: 'ko', name: '한국어',              flag: 'https://flagcdn.com/w20/kr.png' },
  { code: 'pt', name: 'Português',         flag: 'https://flagcdn.com/w20/pt.png' },
  { code: 'ru', name: 'Русский',           flag: 'https://flagcdn.com/w20/ru.png' },
  { code: 'it', name: 'Italiano',          flag: 'https://flagcdn.com/w20/it.png' },
  { code: 'nl', name: 'Nederlands',        flag: 'https://flagcdn.com/w20/nl.png' },
  { code: 'tr', name: 'Türkçe',            flag: 'https://flagcdn.com/w20/tr.png' },
  { code: 'vi', name: 'Tiếng Việt',        flag: 'https://flagcdn.com/w20/vn.png' },
  { code: 'th', name: 'ไทย',               flag: 'https://flagcdn.com/w20/th.png' },
  { code: 'id', name: 'Bahasa Indonesia',  flag: 'https://flagcdn.com/w20/id.png' },
];

export const useTranslation = () => {
  const languages = DEFAULT_LANGUAGES;

  // Read persisted language on first render (before hydration mismatch window)
  const [currentLanguage, setCurrentLanguage] = useState('en');
  const [isLoading, setIsLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const initialized = useRef(false);

  // On mount: restore previously selected language without page reload
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    const saved = typeof window !== 'undefined'
      ? (localStorage.getItem('rtm_language') || 'en')
      : 'en';

    if (saved !== 'en') {
      // Small delay so the page renders in English first, then translates
      setTimeout(() => {
        changeLanguage(saved);
      }, 400);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const changeLanguage = useCallback(async (langCode) => {
    if (langCode === translationEngine.getLanguage()) return;

    setIsLoading(true);
    setProgress(0);

    await translationEngine.setLanguage(langCode, (pct) => {
      setProgress(pct);
    });

    setCurrentLanguage(langCode);
    setIsLoading(false);
    setProgress(100);
  }, []);

  const getCurrentLanguageInfo = useCallback(() => {
    return languages.find(l => l.code === currentLanguage) || languages[0];
  }, [currentLanguage]);

  const isRTL = useCallback(() => {
    return ['ar', 'he', 'fa', 'ur'].includes(currentLanguage);
  }, [currentLanguage]);

  return {
    currentLanguage,
    languages,
    isLoading,
    progress,
    changeLanguage,
    getCurrentLanguageInfo,
    isRTL,
  };
};
