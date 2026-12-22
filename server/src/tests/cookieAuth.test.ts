import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { createApp } from '../app.js';
import { connectDB } from '../config/db.js';
import { User } from '../models/User.js';
import { RevokedToken } from '../models/RevokedToken.js';
import { SESSION_COOKIE_NAME } from '../utils/sessionCookie.js';

describe('HttpOnly Cookie Auth, CSRF Origin Guard & Logout Revocation', () => {
  let app: any;
  const stamp = Date.now();
  const email = `cookie-auth-${stamp}@example.com`;
  let userId: mongoose.Types.ObjectId;

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) await connectDB();
    app = createApp();
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Cookie Patron',
      email,
      password: 'Password123!',
    });
    expect(reg.status).toBe(201);
    userId = new mongoose.Types.ObjectId(reg.body.user._id);
  });

  afterAll(async () => {
    await User.deleteOne({ _id: userId });
    await RevokedToken.deleteMany({});
    await mongoose.connection.close();
  });

  it('sets HttpOnly SameSite=Lax cookie on login, authenticates via cookie, blocks cross-site Origin mutation, and revokes jti on logout', async () => {
    // 1. Login sets HttpOnly cookie
    const loginRes = await request(app).post('/api/auth/login').send({ email, password: 'Password123!' });
    expect(loginRes.status).toBe(200);
    const setCookies = loginRes.headers['set-cookie'] as unknown as string[] | undefined;
    expect(setCookies?.length).toBeGreaterThan(0);
    const sessionHeader = setCookies!.find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`));
    expect(sessionHeader).toBeDefined();
    expect(sessionHeader).toMatch(/HttpOnly/i);
    expect(sessionHeader).toMatch(/SameSite=Lax/i);
    expect(sessionHeader).toMatch(/Path=\//i);

    const cookiePair = sessionHeader!.split(';')[0];
    const bearerToken = loginRes.body.token as string;
    const decoded = jwt.decode(bearerToken) as { jti?: string };
    expect(decoded.jti).toBeTruthy();

    // 2. Cookie alone authenticates GET /api/auth/me (no Authorization header)
    const meRes = await request(app).get('/api/auth/me').set('Cookie', cookiePair);
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe(email);

    // 3. Cross-site Origin on cookie-authenticated mutation is blocked (CSRF defense-in-depth)
    const csrfRes = await request(app)
      .patch('/api/auth/profile')
      .set('Cookie', cookiePair)
      .set('Origin', 'https://evil.example')
      .send({ name: 'Hijacked Name' });
    expect(csrfRes.status).toBe(403);
    expect(csrfRes.body.error).toMatch(/cross-site/i);

    // 4. Logout clears the cookie AND revokes the JWT jti server-side
    const logoutRes = await request(app).post('/api/auth/logout').set('Cookie', cookiePair);
    expect(logoutRes.status).toBe(200);
    const clearedCookies = logoutRes.headers['set-cookie'] as unknown as string[] | undefined;
    expect(clearedCookies?.some((c) => c.startsWith(`${SESSION_COOKIE_NAME}=;`) || c.includes('Expires=Thu, 01 Jan 1970'))).toBe(true);

    expect(await RevokedToken.exists({ jti: decoded.jti })).toBeTruthy();

    // 5. Reusing the exact same cookie OR Bearer token after logout is rejected with 401
    expect((await request(app).get('/api/auth/me').set('Cookie', cookiePair)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${bearerToken}`)).status).toBe(401);
  });
});
