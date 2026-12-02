"use client";

import React, { useEffect, useRef } from "react";

const RECAPTCHA_SCRIPT_ID = "google-recaptcha-script";

export const RECAPTCHA_SITE_KEY = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY || "";

/**
 * Reusable Google reCAPTCHA v2 ("I'm not a robot") checkbox widget.
 * Loads Google's official script explicitly and handles SPA re-renders & resets safely.
 */
export default function ReCaptchaBox({ onVerify, onExpire, resetTrigger = 0 }) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const onVerifyRef = useRef(onVerify);
  const onExpireRef = useRef(onExpire);

  onVerifyRef.current = onVerify;
  onExpireRef.current = onExpire;

  useEffect(() => {
    if (!RECAPTCHA_SITE_KEY || typeof window === "undefined") return;

    let cancelled = false;

    const renderWidget = () => {
      if (cancelled || !containerRef.current || !window.grecaptcha?.render) return;
      if (widgetIdRef.current !== null) return;

      containerRef.current.innerHTML = "";
      widgetIdRef.current = window.grecaptcha.render(containerRef.current, {
        sitekey: RECAPTCHA_SITE_KEY,
        callback: (token) => onVerifyRef.current?.(token),
        "expired-callback": () => onExpireRef.current?.(),
        "error-callback": () => onExpireRef.current?.(),
      });
    };

    if (window.grecaptcha?.render) {
      renderWidget();
      return () => {
        cancelled = true;
      };
    }

    // Register queue callback so multiple components or mounts share one script load
    if (!window.__recaptchaReadyCallbacks) {
      window.__recaptchaReadyCallbacks = [];
    }
    window.__recaptchaReadyCallbacks.push(renderWidget);

    if (!window.onRecaptchaScriptLoad) {
      window.onRecaptchaScriptLoad = () => {
        const queue = window.__recaptchaReadyCallbacks || [];
        queue.forEach((cb) => {
          try {
            cb();
          } catch {}
        });
        window.__recaptchaReadyCallbacks = [];
      };
    }

    if (!document.getElementById(RECAPTCHA_SCRIPT_ID)) {
      const script = document.createElement("script");
      script.id = RECAPTCHA_SCRIPT_ID;
      script.src =
        "https://www.google.com/recaptcha/api.js?onload=onRecaptchaScriptLoad&render=explicit";
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    return () => {
      cancelled = true;
    };
  }, []);

  // Reset widget when parent increments resetTrigger
  useEffect(() => {
    if (resetTrigger > 0 && widgetIdRef.current !== null && window.grecaptcha?.reset) {
      try {
        window.grecaptcha.reset(widgetIdRef.current);
      } catch {}
    }
  }, [resetTrigger]);

  if (!RECAPTCHA_SITE_KEY) {
    return (
      <div className="p-3 rounded border border-amber-300 bg-amber-50 text-amber-900 text-xs">
        <strong>reCAPTCHA Setup Pending:</strong> Add{" "}
        <code className="bg-amber-100 px-1 rounded">NEXT_PUBLIC_RECAPTCHA_SITE_KEY</code> &amp;{" "}
        <code className="bg-amber-100 px-1 rounded">RECAPTCHA_SECRET_KEY</code> to{" "}
        <code className="bg-amber-100 px-1 rounded">.env.local</code> to show the Google reCAPTCHA box.
      </div>
    );
  }

  return (
    <div className="my-1">
      <div ref={containerRef} />
    </div>
  );
}
