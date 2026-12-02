"use client";
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { translationEngine } from '@/lib/translationEngine';

/**
 * TranslationProvider
 *
 * Sits at the top of ClientLayout. On every route change it:
 *  1. Immediately hides the page content (opacity 0) so the English flash
 *     is never visible.
 *  2. Waits for the new DOM to fully paint (double rAF).
 *  3. Runs translation (cached = instant, uncached = API call).
 *  4. Fades the content back in (opacity 1 with a short CSS transition).
 *
 * On first mount the same hide→translate→show cycle runs if a non-English
 * language is saved.
 */
const TranslationProvider = ({ children }) => {
  const pathname    = usePathname();
  const prevPath    = useRef(null);
  const mainRef     = useRef(null);    // reference to <main> element
  const isFirstMount = useRef(true);

  // ── helper: hide page content ──────────────────────────────────────────────
  const hideContent = () => {
    const main = document.querySelector('main');
    if (main) {
      main.style.transition = 'none';
      main.style.opacity    = '0';
    }
  };

  // ── helper: show page content (smooth fade-in) ─────────────────────────────
  const showContent = () => {
    const main = document.querySelector('main');
    if (main) {
      main.style.transition = 'opacity 0.18s ease';
      main.style.opacity    = '1';
    }
  };

  // ── on mount: restore saved language ──────────────────────────────────────
  useEffect(() => {
    const saved = localStorage.getItem('rtm_language') || 'en';
    prevPath.current = pathname;

    if (saved === 'en') return;

    // Hide immediately so user never sees English
    hideContent();

    requestAnimationFrame(() => {
      requestAnimationFrame(async () => {
        await translationEngine.retranslate(saved);
        showContent();
      });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── on route change: re-translate new page DOM ────────────────────────────
  useEffect(() => {
    // Skip the very first run (handled by mount effect above)
    if (prevPath.current === null) return;
    if (prevPath.current === pathname) return;

    prevPath.current = pathname;

    const saved = localStorage.getItem('rtm_language') || 'en';
    if (saved === 'en') return;

    // Hide content BEFORE the new page paints — this eliminates the flash.
    // We do it synchronously here (not inside rAF) so it happens immediately
    // when pathname changes, before React commits the new page DOM.
    hideContent();

    requestAnimationFrame(() => {
      requestAnimationFrame(async () => {
        await translationEngine.retranslate(saved);
        showContent();
      });
    });
  }, [pathname]);

  return <>{children}</>;
};

export default TranslationProvider;
