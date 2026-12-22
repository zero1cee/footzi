import { describe, it, expect, vi, beforeEach } from 'vitest';
import { bearerHeaders, COOKIE_SESSION_TOKEN } from '@/lib/auth';
import { useAuthStore } from '@/store/useAuthStore';

describe('Client HttpOnly Cookie Auth', () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({ user: null, token: null, isAuthenticated: false, error: null });
    vi.restoreAllMocks();
  });

  it('omits Authorization header for cookie sessions and preserves explicit Bearer tokens', () => {
    expect(bearerHeaders(COOKIE_SESSION_TOKEN)).toEqual({});
    expect(bearerHeaders(null)).toEqual({});
    expect(bearerHeaders('real-test-jwt')).toEqual({ Authorization: 'Bearer real-test-jwt' });
  });

  it('never persists raw JWTs into localStorage on login and uses the cookie marker in memory', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          message: 'Login successful',
          token: 'secret-raw-jwt-must-not-be-stored',
          user: { _id: 'u1', name: 'Patron', email: 'patron@example.com', role: 'customer' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const ok = await useAuthStore.getState().login('patron@example.com', 'Password123!');
    expect(ok).toBe(true);
    expect(useAuthStore.getState().token).toBe(COOKIE_SESSION_TOKEN);
    expect(useAuthStore.getState().isAuthenticated).toBe(true);

    const stored = localStorage.getItem('footzi-auth-storage') || '';
    expect(stored).not.toContain('secret-raw-jwt-must-not-be-stored');
    expect(stored).not.toContain('"token"');
  });
});
