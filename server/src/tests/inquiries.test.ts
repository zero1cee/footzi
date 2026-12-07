import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { connectDB } from '../config/db.js';
import { NewsletterSubscriber } from '../models/NewsletterSubscriber.js';
import { ContactInquiry } from '../models/ContactInquiry.js';
import { testOutbox } from '../services/emailService.js';

const app = createApp();
const stamp = Date.now();
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Newsletter subscriptions & Contact concierge inquiries', () => {
  const testEmail = `journal-${stamp}@example.com`;
  const contactEmail = `patron-inq-${stamp}@example.com`;
  let adminToken = '';
  let demoAdminToken = '';
  let createdInquiryId = '';

  const login = async (email: string) =>
    (await request(app).post('/api/auth/login').send({ email, password: 'Footzi@2026' })).body.token as string;

  beforeAll(async () => {
    await connectDB();
    adminToken = await login('admin@footzi.in');
    demoAdminToken = await login('demo-admin@footzi.in');
  });

  beforeEach(() => {
    testOutbox.length = 0;
  });

  afterAll(async () => {
    await NewsletterSubscriber.deleteMany({ email: testEmail });
    await ContactInquiry.deleteMany({ email: contactEmail });
    await mongoose.connection.close();
  });

  it('persists new newsletter subscribers, sends a welcome email once, and treats repeats idempotently', async () => {
    const bad = await request(app).post('/api/newsletter/subscribe').send({ email: 'not-an-email' });
    expect(bad.status).toBe(400);

    const first = await request(app).post('/api/newsletter/subscribe').send({ email: `  ${testEmail.toUpperCase()}  ` });
    expect(first.status).toBe(201);
    expect(first.body.alreadySubscribed).toBe(false);
    expect(first.body.privilegeCode).toBeTruthy();

    const stored = await NewsletterSubscriber.findOne({ email: testEmail }).lean();
    expect(stored).toBeTruthy();
    expect(testOutbox.some((m) => m.to === testEmail && m.subject.includes('Footzi Privé'))).toBe(true);

    testOutbox.length = 0;
    const second = await request(app).post('/api/newsletter/subscribe').send({ email: testEmail });
    expect(second.status).toBe(200);
    expect(second.body.alreadySubscribed).toBe(true);
    expect(testOutbox).toHaveLength(0);
  });

  it('saves contact inquiries with a reference ID, emails confirmation & support alert, and guards admin access', async () => {
    const res = await request(app).post('/api/contact').send({
      name: 'Arjun Kapoor',
      email: contactEmail,
      phone: '9876543210',
      subject: 'Fit & Sizing Query',
      message: 'Should I pick UK 8 or UK 9 for wide feet?',
    });
    expect(res.status).toBe(201);
    expect(res.body.reference).toMatch(/^INQ-[A-F0-9]{6}$/);

    const saved = await ContactInquiry.findOne({ reference: res.body.reference }).lean();
    expect(saved).toBeTruthy();
    expect(saved!.customerName).toBe('Arjun Kapoor');
    createdInquiryId = String(saved!._id);

    expect(testOutbox.some((m) => m.to === contactEmail && m.subject.includes(res.body.reference))).toBe(true);
    expect(testOutbox.some((m) => m.to === 'customer@support.footzi.in' && m.text.includes('wide feet'))).toBe(true);

    // Demo admin sees masked PII and cannot mutate status
    const demoList = await request(app).get('/api/admin/inquiries').set(auth(demoAdminToken));
    expect(demoList.status).toBe(200);
    const demoRaw = JSON.stringify(demoList.body);
    expect(demoRaw).not.toContain(contactEmail);
    expect(demoRaw).not.toContain('Arjun Kapoor');
    expect(demoRaw).not.toContain('9876543210');

    const demoMutate = await request(app).patch(`/api/admin/inquiries/${createdInquiryId}/resolve`).set(auth(demoAdminToken));
    expect(demoMutate.status).toBe(403);

    // Full admin sees inquiry and can mark it resolved
    const adminList = await request(app).get('/api/admin/inquiries').set(auth(adminToken));
    expect(adminList.status).toBe(200);
    expect(adminList.body.inquiries.some((i: any) => i.reference === res.body.reference)).toBe(true);

    const resolved = await request(app).patch(`/api/admin/inquiries/${createdInquiryId}/resolve`).set(auth(adminToken));
    expect(resolved.status).toBe(200);
    expect(resolved.body.inquiry.status).toBe('resolved');
  });
});
