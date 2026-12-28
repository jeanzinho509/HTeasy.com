import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: 'light' | 'dark' | 'auto';
          callback?: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

const TURNSTILE_SCRIPT_ID = 'hteasy-turnstile-script';
const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let turnstileLoadPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.resolve();
  }
  if (window.turnstile) {
    return Promise.resolve();
  }
  if (turnstileLoadPromise) {
    return turnstileLoadPromise;
  }

  turnstileLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.getElementById(
      TURNSTILE_SCRIPT_ID
    ) as HTMLScriptElement | null;

    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          turnstileLoadPromise = null;
          reject(new Error('TURNSTILE_SCRIPT_LOAD_FAILED'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.id = TURNSTILE_SCRIPT_ID;
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      turnstileLoadPromise = null;
      reject(new Error('TURNSTILE_SCRIPT_LOAD_FAILED'));
    };
    document.head.appendChild(script);
  });

  return turnstileLoadPromise;
}

export function getConfiguredTurnstileSiteKey(overrideKey?: string): string {
  const candidate =
    overrideKey ??
    (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined) ??
    '';
  return candidate.trim();
}

export interface TurnstileWidgetProps {
  siteKey?: string;
  resetSignal?: number;
  onToken: (token: string) => void;
  onExpire?: () => void;
  onError?: () => void;
}

export function TurnstileWidget({
  siteKey: siteKeyOverride,
  resetSignal = 0,
  onToken,
  onExpire,
  onError,
}: TurnstileWidgetProps) {
  const { t } = useTranslation();
  const siteKey = getConfiguredTurnstileSiteKey(siteKeyOverride);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const callbacksRef = useRef({ onToken, onExpire, onError });
  callbacksRef.current = { onToken, onExpire, onError };

  useEffect(() => {
    if (!siteKey) return;

    let cancelled = false;
    setLoadFailed(false);

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;

        if (widgetIdRef.current) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // ignore cleanup errors
          }
          widgetIdRef.current = null;
        }

        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: 'light',
          callback: (token: string) => {
            callbacksRef.current.onToken(token);
          },
          'expired-callback': () => {
            callbacksRef.current.onToken('');
            callbacksRef.current.onExpire?.();
          },
          'error-callback': () => {
            callbacksRef.current.onToken('');
            callbacksRef.current.onError?.();
          },
        });
      })
      .catch(() => {
        if (cancelled) return;
        setLoadFailed(true);
        callbacksRef.current.onToken('');
        callbacksRef.current.onError?.();
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore cleanup errors
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey]);

  useEffect(() => {
    if (!siteKey || resetSignal === 0) return;
    if (widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // ignore reset errors
      }
    }
    callbacksRef.current.onToken('');
  }, [siteKey, resetSignal]);

  if (!siteKey) {
    return null;
  }

  return (
    <div className="space-y-1.5" data-testid="turnstile-container">
      <div className="flex items-center gap-1.5 text-xs font-medium text-gray-600">
        <ShieldCheck size={14} className="text-brand-primary" />
        <span>{t('auth.captchaLabel')}</span>
      </div>
      <div ref={containerRef} className="min-h-[65px]" />
      {loadFailed && (
        <p className="text-xs font-medium text-red-700">
          {t('auth.captchaLoadError')}
        </p>
      )}
    </div>
  );
}
