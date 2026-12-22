import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { isProduction } from '../config/env.js';

export const SESSION_COOKIE_NAME = 'footzi_session';

const DEFAULT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** Reads the session JWT from the Cookie header without needing cookie-parser. */
export const readSessionCookie = (req: Request): string | undefined => {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === SESSION_COOKIE_NAME) {
      const val = part.slice(eq + 1).trim();
      if (!val) return undefined;
      try {
        return decodeURIComponent(val);
      } catch {
        return val;
      }
    }
  }
  return undefined;
};

const maxAgeForToken = (token: string): number => {
  const decoded = jwt.decode(token) as { exp?: number } | null;
  if (decoded?.exp) {
    const remaining = decoded.exp * 1000 - Date.now();
    if (remaining > 0) return remaining;
  }
  return DEFAULT_MAX_AGE_MS;
};

const baseCookieOptions = () => ({
  httpOnly: true,
  secure: isProduction,
  sameSite: 'lax' as const,
  path: '/',
});

export const setSessionCookie = (res: Response, token: string): void => {
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...baseCookieOptions(),
    maxAge: maxAgeForToken(token),
  });
};

export const clearSessionCookie = (res: Response): void => {
  res.clearCookie(SESSION_COOKIE_NAME, baseCookieOptions());
};
