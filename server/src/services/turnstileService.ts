const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const VERIFY_TIMEOUT_MS = 5000;

export interface TurnstileVerificationResult {
  ok: boolean;
  skipped?: boolean;
  status?: number;
  error?: string;
}

/**
 * Verifies a Cloudflare Turnstile token server-side when TURNSTILE_SECRET_KEY is configured.
 * Leaves unconfigured development/demo environments fail-open.
 */
export const verifyTurnstileToken = async (
  token: string | undefined,
  remoteIp?: string
): Promise<TurnstileVerificationResult> => {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    return { ok: true, skipped: true };
  }

  const trimmedToken = typeof token === 'string' ? token.trim() : '';
  if (!trimmedToken) {
    return {
      ok: false,
      status: 400,
      error: 'Please complete the security verification check and try again.',
    };
  }

  try {
    const body = new URLSearchParams({
      secret,
      response: trimmedToken,
    });
    if (remoteIp) {
      body.set('remoteip', remoteIp);
    }

    const response = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        ok: false,
        status: 503,
        error: 'Security verification service is temporarily unavailable. Please try again.',
      };
    }

    const result = (await response.json()) as { success?: boolean };
    if (!result?.success) {
      return {
        ok: false,
        status: 403,
        error: 'Security verification failed or expired. Please try the check again.',
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      status: 503,
      error: 'Security verification service is temporarily unavailable. Please try again.',
    };
  }
};
