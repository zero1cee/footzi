import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  deliver,
  deliverWithDiagnostics,
  parseSender,
  activeProvider,
  getEmailDeliveryStatus,
  clearLastEmailError,
  emailService,
  testOutbox,
} from '../services/emailService.js';

const message = { to: 'customer@example.com', subject: 'Hello', html: '<p>Hi</p>', text: 'Hi' };
const KEYS = ['BREVO_API_KEY', 'RESEND_API_KEY', 'EMAIL_FROM', 'SUPPORT_EMAIL', 'NODE_ENV'] as const;

describe('email providers', () => {
  const fetchMock = vi.fn();
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of KEYS) {
      saved[k] = process.env[k];
      if (k !== 'NODE_ENV') delete process.env[k];
    }
    clearLastEmailError();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('parses a sender with and without a display name', () => {
    expect(parseSender('Footzi <orders@example.com>')).toEqual({ name: 'Footzi', email: 'orders@example.com' });
    expect(parseSender('"Footzi Atelier" <orders@example.com>')).toEqual({ name: 'Footzi Atelier', email: 'orders@example.com' });
    expect(parseSender('orders@example.com')).toEqual({ email: 'orders@example.com' });
  });

  it('only logs when no provider key is set', async () => {
    expect(activeProvider()).toBe('none');
    expect(await deliver(message)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends through Brevo with its api-key header and a verified sender', async () => {
    process.env.BREVO_API_KEY = 'xkeysib-test';
    process.env.EMAIL_FROM = 'Footzi <me@gmail.com>';
    fetchMock.mockResolvedValue({ ok: true, status: 201, text: async () => '' });

    expect(await deliver(message)).toBe(true);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.headers['api-key']).toBe('xkeysib-test');
    expect(init.headers.Authorization).toBeUndefined();
    expect(JSON.parse(init.body)).toEqual({
      sender: { name: 'Footzi', email: 'me@gmail.com' },
      replyTo: { email: 'customer@support.footzi.in' },
      to: [{ email: 'customer@example.com' }],
      subject: 'Hello',
      htmlContent: '<p>Hi</p>',
      textContent: 'Hi',
    });
  });

  it('refuses to call Brevo without a sender, and says why', async () => {
    process.env.BREVO_API_KEY = 'xkeysib-test';
    expect(await deliver(message)).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('EMAIL_FROM'));
  });

  it('falls back to Resend when only its key is set', async () => {
    process.env.RESEND_API_KEY = 're_test';
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '' });

    expect(await deliver(message)).toBe(true);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers.Authorization).toBe('Bearer re_test');
    expect(JSON.parse(init.body).reply_to).toBe('customer@support.footzi.in');
  });

  it('prefers Brevo when both keys are set', async () => {
    process.env.BREVO_API_KEY = 'xkeysib-test';
    process.env.RESEND_API_KEY = 're_test';
    process.env.EMAIL_FROM = 'me@gmail.com';
    fetchMock.mockResolvedValue({ ok: true, status: 201, text: async () => '' });

    await deliver(message);
    expect(fetchMock.mock.calls[0][0]).toContain('brevo.com');
  });

  it('reports a provider rejection and a network failure without throwing', async () => {
    process.env.BREVO_API_KEY = 'xkeysib-test';
    process.env.EMAIL_FROM = 'me@gmail.com';

    fetchMock.mockResolvedValueOnce({ ok: false, status: 401, text: async () => 'Key not found' });
    expect(await deliver(message)).toBe(false);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('brevo rejected'));

    fetchMock.mockRejectedValue(new Error('network down'));
    expect(await deliver(message)).toBe(false);
    expect(getEmailDeliveryStatus().lastError).toMatchObject({ provider: 'brevo', message: 'network down' });
  });

  it('redacts sensitive email bodies/recipients from stdout logs when unconfigured in production', async () => {
    process.env.NODE_ENV = 'production';
    expect(
      await deliver({
        to: 'customer@example.com',
        subject: 'Reset your Footzi password',
        html: '<p>Reset</p>',
        text: 'Link: https://footzi.in/reset-password?token=secret-reset-token-123',
      })
    ).toBe(false);
    expect(console.log).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('Delivery skipped'));
    const warnArg = String((console.warn as any).mock.calls[0][0]);
    expect(warnArg).not.toContain('secret-reset-token-123');
    expect(warnArg).not.toContain('customer@example.com');
  });

  it('flags unverified Resend sandbox or free-webmail senders and clears lastError after a verified send', async () => {
    expect(getEmailDeliveryStatus()).toMatchObject({ provider: 'none', configured: false, ready: false, sandboxOnly: false });

    process.env.RESEND_API_KEY = 're_test';
    expect(getEmailDeliveryStatus()).toMatchObject({
      provider: 'resend',
      configured: true,
      ready: false,
      sandboxOnly: true,
      senderEmail: 'onboarding@resend.dev',
    });

    process.env.EMAIL_FROM = 'Footzi <owner@gmail.com>';
    expect(getEmailDeliveryStatus()).toMatchObject({
      provider: 'resend',
      ready: false,
      sandboxOnly: false,
      senderDomain: 'gmail.com',
    });

    process.env.EMAIL_FROM = 'Footzi <orders@footzi.in>';
    expect(getEmailDeliveryStatus()).toMatchObject({
      provider: 'resend',
      ready: true,
      sandboxOnly: false,
      senderDomain: 'footzi.in',
      issues: [],
    });

    fetchMock.mockResolvedValueOnce({ ok: false, status: 403, text: async () => 'Domain not verified' });
    const rejected = await deliverWithDiagnostics(message);
    expect(rejected).toMatchObject({ ok: false, provider: 'resend', status: 403 });
    expect(getEmailDeliveryStatus().lastError?.status).toBe(403);

    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, text: async () => '' });
    const accepted = await deliverWithDiagnostics(message);
    expect(accepted).toMatchObject({ ok: true, provider: 'resend' });
    expect(getEmailDeliveryStatus().lastError).toBeNull();
  });

  it('renders transactional emails with the Bento Atelier theme', async () => {
    const before = testOutbox.length;
    await emailService.passwordReset({ name: 'Anshul', email: 'patron@footzi.in' }, 'tok_123', 60);
    const mailed = testOutbox[before];
    expect(mailed.html).toContain('#ECEEEB');
    expect(mailed.html).toContain('#EAF2EC');
    expect(mailed.html).toContain('#3B664A');
    expect(mailed.html).toContain('#111311');
    expect(mailed.html).toContain('/logo.png');
    expect(mailed.html).toContain('Agra Atelier');
    expect(mailed.html).toContain('border-radius:9999px');
    expect(mailed.html).toContain('/reset-password#token=tok_123');
    testOutbox.length = before;
  });
});
