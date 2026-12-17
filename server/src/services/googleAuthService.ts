import crypto from 'crypto';

export interface GoogleUserPayload {
  sub: string;
  email: string;
  name?: string;
  picture?: string;
}

interface GoogleJwk {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n: string;
  e: string;
}

const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const VALID_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const DEFAULT_CACHE_MS = 60 * 60 * 1000;

let cachedCerts: { keys: GoogleJwk[]; expiresAt: number } | null = null;

const decodeJsonSegment = <T>(segment: string): T => {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as T;
};

const fetchGoogleCerts = async (forceRefresh = false): Promise<GoogleJwk[]> => {
  if (!forceRefresh && cachedCerts && cachedCerts.expiresAt > Date.now()) {
    return cachedCerts.keys;
  }

  const res = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    throw new Error('Could not reach Google to verify sign-in.');
  }

  const body = (await res.json()) as { keys?: GoogleJwk[] };
  if (!Array.isArray(body.keys) || body.keys.length === 0) {
    throw new Error('Google signing keys are temporarily unavailable.');
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : DEFAULT_CACHE_MS;

  cachedCerts = {
    keys: body.keys,
    expiresAt: Date.now() + ttlMs,
  };
  return cachedCerts.keys;
};

export const clearGoogleCertsCache = (): void => {
  cachedCerts = null;
};

/**
 * Verifies a Google Identity Services ID token (JWT) against Google's JWK set,
 * validating signature, issuer, audience, expiration, and email verification.
 */
export const verifyGoogleIdToken = async (
  credential: string,
  expectedClientId: string
): Promise<GoogleUserPayload> => {
  const parts = credential.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid Google sign-in token.');
  }

  const [headerPart, payloadPart, signaturePart] = parts;
  let header: { alg?: string; kid?: string };
  let payload: Record<string, any>;

  try {
    header = decodeJsonSegment(headerPart);
    payload = decodeJsonSegment(payloadPart);
  } catch {
    throw new Error('Invalid Google sign-in token.');
  }

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Google sign-in token.');
  }

  let keys = await fetchGoogleCerts(false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    // Key rotation: refresh Google's certs once before failing
    keys = await fetchGoogleCerts(true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) {
    throw new Error('Could not match Google sign-in key.');
  }

  const publicKey = crypto.createPublicKey({ key: jwk as any, format: 'jwk' });
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerPart}.${payloadPart}`);
  verifier.end();

  const signature = Buffer.from(
    signaturePart.replace(/-/g, '+').replace(/_/g, '/'),
    'base64'
  );
  if (!verifier.verify(publicKey, signature)) {
    throw new Error('Google sign-in signature could not be verified.');
  }

  if (!VALID_ISSUERS.has(String(payload.iss || ''))) {
    throw new Error('Google sign-in issuer is invalid.');
  }

  if (payload.aud !== expectedClientId) {
    throw new Error('Google sign-in client mismatch.');
  }

  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= now) {
    throw new Error('Google sign-in session expired. Please try again.');
  }

  if (payload.email_verified !== true || typeof payload.email !== 'string' || !payload.email) {
    throw new Error('Your Google account must have a verified email address.');
  }

  if (typeof payload.sub !== 'string' || !payload.sub) {
    throw new Error('Google account identifier is missing.');
  }

  return {
    sub: payload.sub,
    email: payload.email,
    name: typeof payload.name === 'string' ? payload.name : undefined,
    picture: typeof payload.picture === 'string' ? payload.picture : undefined,
  };
};
