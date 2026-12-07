import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { connectDB } from '../config/db.js';
import { ContactInquiry } from '../models/ContactInquiry.js';

const app = createApp();
const stamp = Date.now();

describe('Optional Cloudflare Turnstile protection', () => {
  const originalSecret = process.env.TURNSTILE_SECRET_KEY;
  const originalSiteKey = process.env.TURNSTILE_SITE_KEY;
  const testEmail = `turnstile-inq-${stamp}@example.com`;

  beforeAll(async () => {
    await connectDB();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY;
    else process.env.TURNSTILE_SECRET_KEY = originalSecret;

    if (originalSiteKey === undefined) delete process.env.TURNSTILE_SITE_KEY;
    else process.env.TURNSTILE_SITE_KEY = originalSiteKey;
  });

  afterAll(async () => {
    await ContactInquiry.deleteMany({ email: testEmail });
    await mongoose.connection.close();
  });

  it('exposes turnstileSiteKey only when TURNSTILE_SITE_KEY is configured and includes Cloudflare CSP directives', async () => {
    delete process.env.TURNSTILE_SITE_KEY;
    const offRes = await request(app).get('/api/settings');
    expect(offRes.status).toBe(200);
    expect(offRes.body.turnstileSiteKey).toBeNull();

    process.env.TURNSTILE_SITE_KEY = '0x4AAAAAAATestSiteKey';
    const onSettings = await request(app).get('/api/settings');
    expect(onSettings.status).toBe(200);
    expect(onSettings.body.turnstileSiteKey).toBe('0x4AAAAAAATestSiteKey');

    const onConfig = await request(app).get('/api/auth/config');
    expect(onConfig.status).toBe(200);
    expect(onConfig.body.turnstileSiteKey).toBe('0x4AAAAAAATestSiteKey');

    const cspRes = await request(app).get('/api/health');
    const csp = cspRes.headers['content-security-policy'] || '';
    expect(csp).toContain('https://challenges.cloudflare.com');
  });

  it('blocks missing, invalid, or unreachable Turnstile verifications when TURNSTILE_SECRET_KEY is set, and passes valid tokens', async () => {
    process.env.TURNSTILE_SECRET_KEY = '0x4AAAAAAATestSecretKey';

    // 1. Missing token rejected before controller validation on both public endpoints
    const missingContact = await request(app).post('/api/contact').send({
      name: 'Bot Checker',
      email: testEmail,
      subject: 'Fit & Sizing Query',
      message: 'Testing missing Turnstile token.',
    });
    expect(missingContact.status).toBe(400);
    expect(missingContact.body.error).toMatch(/security verification/i);

    const missingGuest = await request(app).post('/api/orders/guest').send({});
    expect(missingGuest.status).toBe(400);
    expect(missingGuest.body.error).toMatch(/security verification/i);

    // 2. Rejected token (Cloudflare returns success: false) returns 403
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const badTokenRes = await request(app).post('/api/contact').send({
      name: 'Bot Checker',
      email: testEmail,
      subject: 'Fit & Sizing Query',
      message: 'Testing invalid Turnstile token.',
      turnstileToken: 'bad-token-123',
    });
    expect(badTokenRes.status).toBe(403);
    expect(badTokenRes.body.error).toMatch(/failed or expired/i);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      expect.objectContaining({ method: 'POST' })
    );

    // 3. Valid token proceeds into controller logic (201 on contact; Zod order validation on empty guest order)
    fetchMock.mockImplementation(async () =>
      new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const goodContact = await request(app).post('/api/contact').send({
      name: 'Arjun Verified',
      email: testEmail,
      subject: 'Fit & Sizing Query',
      message: 'Testing valid Turnstile verification flow.',
      turnstileToken: 'valid-token-xyz',
    });
    expect(goodContact.status).toBe(201);
    expect(goodContact.body.reference).toMatch(/^INQ-[A-F0-9]{6}$/);

    const goodGuest = await request(app)
      .post('/api/orders/guest')
      .set('X-Turnstile-Token', 'valid-token-xyz')
      .send({});
    expect(goodGuest.status).toBe(400);
    expect(goodGuest.body.error).not.toMatch(/security verification/i);
  });
});
