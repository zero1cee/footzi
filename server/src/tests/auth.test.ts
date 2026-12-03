import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import crypto from 'crypto';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { connectDB } from '../config/db.js';
import { User } from '../models/User.js';
import { clearGoogleCertsCache } from '../services/googleAuthService.js';

const app = createApp();

describe('Authentication & Cart API Suite', () => {
  beforeAll(async () => {
    await connectDB();
  });

  afterAll(async () => {
    // Clean up test users
    await User.deleteMany({ email: /test.*@example\.com/ });
    await mongoose.connection.close();
  });

  const testUser = {
    name: 'Kabir Singhania',
    email: `test-${Date.now()}@example.com`,
    password: 'Password@123',
    phone: '+91 99988 77766',
  };

  let authToken = '';

  it('POST /api/auth/register - should register a new patron and return token', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send(testUser);

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('token');
    expect(res.body).toHaveProperty('user');
    expect(res.body.user.email).toBe(testUser.email.toLowerCase());
    expect(res.body.user.name).toBe(testUser.name);
    expect(res.body.user).not.toHaveProperty('passwordHash');

    authToken = res.body.token;
  });

  it('POST /api/auth/register - should reject registration with duplicate email', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send(testUser);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/already exists/i);
  });

  it('POST /api/auth/register - should reject invalid email format', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Invalid Email User',
        email: 'invalid-email-string',
        password: 'Password@123',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Validation failed');
  });

  it('POST /api/auth/login - should authenticate user with correct password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: testUser.email,
        password: testUser.password,
      });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('token');
    expect(res.body.user.email).toBe(testUser.email.toLowerCase());
  });

  it('POST /api/auth/login - should reject authentication with incorrect password', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({
        email: testUser.email,
        password: 'WrongPassword999',
      });

    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/invalid email or password/i);
  });

  it('GET /api/auth/me - should return current user when valid Bearer token provided', async () => {
    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('user');
    expect(res.body.user.email).toBe(testUser.email.toLowerCase());
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('GET /api/auth/me - should reject requests without token', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/authentication required/i);
  });

  it('GET /api/cart - should retrieve cart for authenticated user', async () => {
    const res = await request(app)
      .get('/api/cart')
      .set('Authorization', `Bearer ${authToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('items');
    expect(Array.isArray(res.body.items)).toBe(true);
  });

  describe('Google Sign-Up & Sign-In', () => {
    const b64url = (data: Buffer | string) =>
      (typeof data === 'string' ? Buffer.from(data, 'utf8') : data)
        .toString('base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');

    const signGoogleToken = (privateKey: crypto.KeyObject, kid: string, payload: Record<string, unknown>) => {
      const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
      const body = b64url(JSON.stringify(payload));
      const signer = crypto.createSign('RSA-SHA256');
      signer.update(`${header}.${body}`);
      signer.end();
      const sig = b64url(signer.sign(privateKey));
      return `${header}.${body}.${sig}`;
    };

    it('creates a new customer on first-time Google sign-up and signs in cleanly thereafter', async () => {
      const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
      const jwk = { ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>), kid: 'google-test-kid', use: 'sig', alg: 'RS256' };

      const prevClientId = process.env.GOOGLE_CLIENT_ID;
      process.env.GOOGLE_CLIENT_ID = 'footzi-test-client.apps.googleusercontent.com';
      clearGoogleCertsCache();

      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(JSON.stringify({ keys: [jwk] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=300' },
        })
      );

      try {
        const cfg = await request(app).get('/api/auth/config');
        expect(cfg.status).toBe(200);
        expect(cfg.body.googleClientId).toBe('footzi-test-client.apps.googleusercontent.com');

        const email = `test-google-${Date.now()}@example.com`;
        const validCredential = signGoogleToken(privateKey, 'google-test-kid', {
          iss: 'https://accounts.google.com',
          aud: 'footzi-test-client.apps.googleusercontent.com',
          sub: `google-sub-${Date.now()}`,
          email,
          email_verified: true,
          name: 'Meera Rajput',
          exp: Math.floor(Date.now() / 1000) + 3600,
        });

        // First-time signup creates customer account (201)
        const firstRes = await request(app).post('/api/auth/google').send({ credential: validCredential });
        expect(firstRes.status).toBe(201);
        expect(firstRes.body.isNewUser).toBe(true);
        expect(firstRes.body.token).toBeTruthy();
        expect(firstRes.body.user.email).toBe(email);
        expect(firstRes.body.user.name).toBe('Meera Rajput');
        expect(firstRes.body.user.role).toBe('customer');
        expect(firstRes.body.user).not.toHaveProperty('googleId');
        expect(firstRes.body.user).not.toHaveProperty('passwordHash');

        // Returning sign-in reuses existing customer account (200)
        const secondRes = await request(app).post('/api/auth/google').send({ credential: validCredential });
        expect(secondRes.status).toBe(200);
        expect(secondRes.body.isNewUser).toBe(false);
        expect(secondRes.body.user._id).toBe(firstRes.body.user._id);

        // Password login on Google-only account gives helpful error
        const passwordAttempt = await request(app).post('/api/auth/login').send({ email, password: 'AnyPassword123' });
        expect(passwordAttempt.status).toBe(401);
        expect(passwordAttempt.body.error).toMatch(/continue with Google/i);

        // Token for wrong audience is rejected
        const wrongAud = signGoogleToken(privateKey, 'google-test-kid', {
          iss: 'https://accounts.google.com',
          aud: 'wrong-client-id',
          sub: 'sub-wrong',
          email,
          email_verified: true,
          exp: Math.floor(Date.now() / 1000) + 3600,
        });
        const badRes = await request(app).post('/api/auth/google').send({ credential: wrongAud });
        expect(badRes.status).toBe(401);
        expect(badRes.body.error).toMatch(/client mismatch/i);
      } finally {
        fetchSpy.mockRestore();
        clearGoogleCertsCache();
        if (prevClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
        else process.env.GOOGLE_CLIENT_ID = prevClientId;
      }
    });
  });
});
