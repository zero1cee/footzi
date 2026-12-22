/**
 * Sentinel placed in Zustand memory to indicate an active browser session backed
 * by the server's HttpOnly `footzi_session` cookie (never a real JWT).
 */
export const COOKIE_SESSION_TOKEN = '__cookie_session__';

/**
 * Returns an Authorization header only when an explicit non-cookie token is passed
 * (e.g. automated tests). Real browser sessions authenticate strictly via HttpOnly cookies.
 */
export const bearerHeaders = (token?: string | null): Record<string, string> =>
  token && token !== COOKIE_SESSION_TOKEN ? { Authorization: `Bearer ${token}` } : {};
