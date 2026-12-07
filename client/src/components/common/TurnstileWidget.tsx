import React, { useEffect, useRef } from 'react';
import { useSettingsStore } from '@/store/useSettingsStore';

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let turnstileScriptPromise: Promise<void> | null = null;

const loadTurnstileScript = (): Promise<void> => {
  if (typeof window === 'undefined') return Promise.resolve();
  if ((window as any).turnstile) return Promise.resolve();
  if (turnstileScriptPromise) return turnstileScriptPromise;

  turnstileScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SCRIPT_SRC}"]`);
    if (existing) {
      if ((window as any).turnstile) return resolve();
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load security verification widget.')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      turnstileScriptPromise = null;
      reject(new Error('Failed to load security verification widget.'));
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
};

/** Returns the active Cloudflare Turnstile site key from build env or runtime shop settings. */
export const useTurnstileSiteKey = (): string | null => {
  const settingsSiteKey = useSettingsStore((s) => s.settings.turnstileSiteKey);
  const envSiteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim();
  return envSiteKey || settingsSiteKey || null;
};

interface TurnstileWidgetProps {
  onTokenChange: (token: string | null) => void;
  resetSignal?: number;
  theme?: 'light' | 'dark' | 'auto';
  className?: string;
}

/**
 * Renders Cloudflare Turnstile when a site key is configured; renders nothing in unconfigured dev/test setups.
 */
export const TurnstileWidget: React.FC<TurnstileWidgetProps> = ({
  onTokenChange,
  resetSignal = 0,
  theme = 'light',
  className = '',
}) => {
  const siteKey = useTurnstileSiteKey();
  const hostRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | number | null>(null);
  const onTokenRef = useRef(onTokenChange);
  onTokenRef.current = onTokenChange;

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;

    loadTurnstileScript()
      .then(() => {
        if (cancelled) return;
        const turnstile = (window as any).turnstile;
        const host = hostRef.current;
        if (!turnstile || !host) return;

        host.innerHTML = '';
        widgetIdRef.current = turnstile.render(host, {
          sitekey: siteKey,
          theme,
          callback: (token: string) => onTokenRef.current(token || null),
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': () => onTokenRef.current(null),
        });
      })
      .catch(() => {
        if (!cancelled) onTokenRef.current(null);
      });

    return () => {
      cancelled = true;
      const turnstile = (window as any).turnstile;
      if (widgetIdRef.current !== null && turnstile?.remove) {
        try {
          turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore teardown errors if script never finished initializing
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, theme]);

  useEffect(() => {
    if (resetSignal === 0) return;
    onTokenRef.current(null);
    const turnstile = (window as any).turnstile;
    if (widgetIdRef.current !== null && turnstile?.reset) {
      try {
        turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset errors
      }
    }
  }, [resetSignal]);

  if (!siteKey) return null;

  return (
    <div className={className} data-testid="turnstile-container">
      <div ref={hostRef} aria-label="Cloudflare security verification" />
    </div>
  );
};
