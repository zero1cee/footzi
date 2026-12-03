import React, { useEffect, useRef, useState } from 'react';
import { authService } from '@/services/authService';
import { useAuthStore } from '@/store/useAuthStore';

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

let gisPromise: Promise<void> | null = null;
const loadGoogleIdentityScript = (): Promise<void> => {
  if ((window as any).google?.accounts?.id) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Could not load Google Sign-In.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisPromise = null;
      reject(new Error('Could not load Google Sign-In.'));
    };
    document.head.appendChild(script);
  });
  return gisPromise;
};

interface Props {
  mode: 'signup' | 'signin';
  onSuccess: () => void;
}

export const GoogleAuthButton: React.FC<Props> = ({ mode, onSuccess }) => {
  const { loginWithGoogle, isLoading, clearError } = useAuthStore();
  const [clientId, setClientId] = useState<string | null>(
    () => (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || null
  );
  const [gsiReady, setGsiReady] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const buttonHostRef = useRef<HTMLDivElement>(null);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  useEffect(() => {
    if (clientId) return;
    let active = true;
    authService
      .getAuthConfig()
      .then((cfg) => {
        if (active && cfg?.googleClientId) {
          setClientId(cfg.googleClientId);
        }
      })
      .catch(() => {
        // Offline or unreachable backend keeps fallback button non-blocking
      });
    return () => {
      active = false;
    };
  }, [clientId]);

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;

    loadGoogleIdentityScript()
      .then(() => {
        if (cancelled) return;
        const googleId = (window as any).google?.accounts?.id;
        const host = buttonHostRef.current;
        if (!googleId || !host) return;

        googleId.initialize({
          client_id: clientId,
          callback: async (response: { credential?: string }) => {
            if (!response?.credential) return;
            clearError();
            setHint(null);
            const ok = await loginWithGoogle(response.credential);
            if (ok) onSuccessRef.current();
          },
        });

        host.innerHTML = '';
        googleId.renderButton(host, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          shape: 'rectangular',
          text: mode === 'signup' ? 'signup_with' : 'continue_with',
          width: Math.min(host.offsetWidth || 360, 400),
          logo_alignment: 'left',
        });
        setGsiReady(true);
      })
      .catch(() => {
        if (!cancelled) setGsiReady(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, mode, loginWithGoogle, clearError]);

  const handleFallbackClick = () => {
    if (!clientId) {
      setHint('Google sign-up requires GOOGLE_CLIENT_ID to be set in your server environment variables.');
      return;
    }
    const googleId = (window as any).google?.accounts?.id;
    if (googleId) {
      googleId.prompt();
    } else {
      setHint('Could not load Google Sign-In. Please check your connection or use email above.');
    }
  };

  return (
    <div className="space-y-2">
      <div
        ref={buttonHostRef}
        className={gsiReady ? 'w-full flex justify-center min-h-[42px]' : 'hidden'}
      />

      {!gsiReady && (
        <button
          type="button"
          onClick={handleFallbackClick}
          disabled={isLoading}
          className="w-full py-2.5 px-4 bg-white hover:bg-ivory-50 text-charcoal-900 border border-ivory-300 hover:border-charcoal-400 rounded-xs text-xs font-semibold tracking-wide transition-colors flex items-center justify-center gap-2.5 shadow-2xs disabled:opacity-50 cursor-pointer"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
            />
          </svg>
          <span>{mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}</span>
        </button>
      )}

      {hint && (
        <p role="status" className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xs">
          {hint}
        </p>
      )}
    </div>
  );
};
