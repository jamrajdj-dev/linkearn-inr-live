import React, { useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { PublicCaptchaConfig } from '../types/linkearn';

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          action?: string;
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId: string) => void;
      remove: (widgetId: string) => void;
    };
    grecaptcha?: {
      ready: (cb: () => void) => void;
      execute: (siteKey: string, opts: { action: string }) => Promise<string>;
    };
  }
}

const scriptLoadPromises = new Map<string, Promise<void>>();

function loadExternalScript(src: string): Promise<void> {
  const existing = scriptLoadPromises.get(src);
  if (existing) return existing;

  const promise = new Promise<void>((resolve, reject) => {
    const existingEl = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existingEl) {
      if (existingEl.dataset.loaded === '1') {
        resolve();
        return;
      }
      existingEl.addEventListener('load', () => resolve(), { once: true });
      existingEl.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      script.dataset.loaded = '1';
      resolve();
    };
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });

  scriptLoadPromises.set(src, promise);
  return promise;
}

export function CaptchaWidget({
  activeCaptcha,
  onToken,
  resetNonce = 0,
  action = 'submit',
  darkMode = false,
}: {
  activeCaptcha: PublicCaptchaConfig | null;
  onToken: (token: string) => void;
  resetNonce?: number;
  action?: string;
  darkMode?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!activeCaptcha) {
      onTokenRef.current('');
      return;
    }

    let cancelled = false;
    setLoadError('');

    if (activeCaptcha.providerId === 'turnstile') {
      void loadExternalScript('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit')
        .then(() => {
          if (cancelled || !containerRef.current || !window.turnstile) return;
          if (widgetIdRef.current) {
            try {
              window.turnstile.remove(widgetIdRef.current);
            } catch {
              // Ignore stale widget id
            }
            widgetIdRef.current = null;
          }
          containerRef.current.innerHTML = '';
          widgetIdRef.current = window.turnstile.render(containerRef.current, {
            sitekey: activeCaptcha.siteKey,
            theme: darkMode ? 'dark' : 'light',
            action,
            callback: (tok: string) => onTokenRef.current(tok),
            'expired-callback': () => onTokenRef.current(''),
            'error-callback': () => onTokenRef.current(''),
          });
        })
        .catch(() => {
          if (!cancelled) {
            setLoadError('Unable to load Cloudflare Turnstile challenge.');
          }
        });

      return () => {
        cancelled = true;
        if (widgetIdRef.current && window.turnstile) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // Ignore cleanup failure
          }
          widgetIdRef.current = null;
        }
      };
    }

    if (activeCaptcha.providerId === 'recaptcha') {
      const url = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(activeCaptcha.siteKey)}`;
      void loadExternalScript(url)
        .then(() => {
          if (cancelled || !window.grecaptcha) return;
          window.grecaptcha.ready(() => {
            if (cancelled || !window.grecaptcha) return;
            void window.grecaptcha
              .execute(activeCaptcha.siteKey, { action })
              .then((tok) => {
                if (!cancelled) onTokenRef.current(tok);
              })
              .catch(() => {
                if (!cancelled) setLoadError('Unable to obtain reCAPTCHA security token.');
              });
          });
        })
        .catch(() => {
          if (!cancelled) setLoadError('Unable to load Google reCAPTCHA security script.');
        });

      return () => {
        cancelled = true;
      };
    }

    return undefined;
  }, [activeCaptcha, action, darkMode]);

  useEffect(() => {
    if (!activeCaptcha || resetNonce === 0) return;
    onTokenRef.current('');

    if (activeCaptcha.providerId === 'turnstile' && widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset failure
      }
      return;
    }

    if (activeCaptcha.providerId === 'recaptcha' && window.grecaptcha) {
      window.grecaptcha.ready(() => {
        if (!window.grecaptcha) return;
        void window.grecaptcha
          .execute(activeCaptcha.siteKey, { action })
          .then((tok) => onTokenRef.current(tok))
          .catch(() => undefined);
      });
    }
  }, [activeCaptcha, resetNonce, action]);

  if (!activeCaptcha) return null;

  return (
    <div className="space-y-1.5">
      {activeCaptcha.providerId === 'turnstile' ? (
        <div
          ref={containerRef}
          className="min-h-[65px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-[#2a2342] bg-slate-50/70 dark:bg-[#100c1c] p-2"
        />
      ) : (
        <div
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-[11px] ${
            darkMode
              ? 'border-white/15 bg-white/5 text-slate-300'
              : 'border-slate-200 dark:border-[#2a2342] bg-slate-50/80 dark:bg-[#100c1c] text-slate-600 dark:text-[#9c94b3]'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Protected by Google reCAPTCHA</span>
          </span>
          <span className="font-mono text-[10px] opacity-75">v3</span>
        </div>
      )}
      {loadError && (
        <p role="alert" className="text-[11px] text-rose-500">
          {loadError}
        </p>
      )}
    </div>
  );
}
