import { Request, Response, NextFunction } from 'express';
import { verifyTurnstileToken } from '../services/turnstileService.js';

/**
 * Guards public unauthenticated endpoints with Cloudflare Turnstile when TURNSTILE_SECRET_KEY is set.
 */
export const requireTurnstileIfConfigured = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const headerToken = req.headers['x-turnstile-token'];
  const token =
    typeof req.body?.turnstileToken === 'string'
      ? req.body.turnstileToken
      : typeof headerToken === 'string'
        ? headerToken
        : undefined;

  const result = await verifyTurnstileToken(token, req.ip);
  if (!result.ok) {
    res.status(result.status || 400).json({ error: result.error || 'Security verification failed.' });
    return;
  }

  next();
};
