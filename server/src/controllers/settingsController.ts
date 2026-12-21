import { Request, Response } from 'express';
import { z } from 'zod';
import { AuthRequest } from '../middleware/auth.js';
import { safeServerError } from '../middleware/errorHandler.js';
import { settingsService } from '../services/settingsService.js';
import { updateSettingsSchema } from '../validators/settingsValidators.js';
import { cacheService } from '../utils/cache.js';
import { configuredSocialLinks } from '../services/seoService.js';
import { deliverWithDiagnostics, EmailDeliveryStatus, getEmailDeliveryStatus } from '../services/emailService.js';

const testEmailSchema = z.object({
  to: z.string().trim().toLowerCase().email('Enter a valid recipient email address').optional(),
});

const visibleEmailStatus = (role?: string): EmailDeliveryStatus => {
  const status = getEmailDeliveryStatus();
  if (role === 'demo_admin' && status.senderEmail && status.senderEmail.includes('@')) {
    const at = status.senderEmail.indexOf('@');
    return { ...status, senderEmail: `${status.senderEmail[0]}***${status.senderEmail.slice(at)}` };
  }
  return status;
};

/** What the storefront needs: shipping rules, the return window, the banner. Public, and cached for a minute with ETag support. */
export const getPublicSettings = async (req: Request, res: Response): Promise<void> => {
  try {
    const settings = await settingsService.get();
    const socialLinks = configuredSocialLinks();
    const publicPayload = {
      ...settings,
      turnstileSiteKey: process.env.TURNSTILE_SITE_KEY?.trim() || null,
      ...(socialLinks.length ? { socialLinks } : {}),
    };
    const etag = cacheService.generateETag(publicPayload);

    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
    res.setHeader('ETag', etag);

    if (cacheService.isFresh(req.headers['if-none-match'] as string, etag)) {
      res.status(304).end();
      return;
    }

    res.status(200).json(publicPayload);
  } catch (error: any) {
    res.status(500).json({ error: safeServerError(error) });
  }
};

export const getSettingsAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const settings = await settingsService.get();
    res.status(200).json({ ...settings, emailStatus: visibleEmailStatus(req.user?.role) });
  } catch (error: any) {
    res.status(500).json({ error: safeServerError(error) });
  }
};

export const getEmailStatusAdmin = (req: AuthRequest, res: Response): void => {
  res.status(200).json(visibleEmailStatus(req.user?.role));
};

export const sendTestEmailAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const parsed = testEmailSchema.parse(req.body ?? {});
    const recipient = parsed.to || req.user?.email;
    if (!recipient) {
      res.status(400).json({ error: 'Enter a valid recipient email address.' });
      return;
    }

    const status = getEmailDeliveryStatus();
    if (!status.configured) {
      res.status(400).json({
        error: 'No email provider is configured. Set BREVO_API_KEY (recommended) or RESEND_API_KEY in server environment variables.',
        emailStatus: visibleEmailStatus(req.user?.role),
      });
      return;
    }
    if (status.provider === 'brevo' && !process.env.EMAIL_FROM?.trim()) {
      res.status(400).json({
        error: 'EMAIL_FROM is required for Brevo and must match a verified sender address.',
        emailStatus: visibleEmailStatus(req.user?.role),
      });
      return;
    }

    const result = await deliverWithDiagnostics({
      to: recipient,
      subject: 'Footzi Email Delivery Verification',
      html: `<p>Your Footzi storefront email configuration is active via <strong>${status.provider}</strong>.</p><p>Sender: ${status.senderEmail || 'configured'}</p>`,
      text: `Your Footzi storefront email configuration is active via ${status.provider}. Sender: ${status.senderEmail || 'configured'}`,
    });

    const latestStatus = visibleEmailStatus(req.user?.role);
    if (!result.ok) {
      res.status(422).json({
        error: `Provider (${result.provider}) rejected the test email${result.status ? ` (HTTP ${result.status})` : ''}: ${result.error || 'Verify your API key and sender domain.'}`,
        emailStatus: latestStatus,
      });
      return;
    }

    res.status(200).json({
      message: `Test email sent to ${recipient} via ${result.provider}.`,
      emailStatus: latestStatus,
    });
  } catch (error: any) {
    if (error.name === 'ZodError') {
      res.status(400).json({ error: error.issues[0]?.message || 'Enter a valid recipient email address.' });
      return;
    }
    res.status(500).json({ error: safeServerError(error, 'Could not run email delivery check.') });
  }
};

export const updateSettingsAdmin = async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const patch = updateSettingsSchema.parse(req.body);
    const settings = await settingsService.update(patch, req.user?.email);
    res.status(200).json({ message: 'Settings saved. New orders use them straight away; the storefront picks them up within a couple of minutes.', settings });
  } catch (error: any) {
    if (error.name === 'ZodError') {
      res.status(400).json({ error: error.issues[0]?.message || 'Please check the values', details: error.issues });
      return;
    }
    res.status(400).json({ error: error.message });
  }
};
