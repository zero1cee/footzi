import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { connectDB } from '../config/db.js';

describe('Performance Timing Headers & Fast Empty Merges', () => {
  let app: any;

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) await connectDB();
    app = createApp();
  });

  afterAll(async () => {
    await mongoose.connection.close();
  });

  it('attaches a safe Server-Timing header on API responses', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['server-timing']).toMatch(/^app;dur=\d+(\.\d+)?$/);
  });
});
