import { describe, it, expect, vi, beforeEach } from 'vitest';
import { optimizeImageUrl, buildImageSrcSet } from '@/lib/utils';
import { useCartStore } from '@/store/useCartStore';
import { useAuthStore } from '@/store/useAuthStore';

describe('Performance Optimizations: Responsive Images & Sync Dedupe', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ token: 'real-test-jwt', isAuthenticated: true });
    useCartStore.setState({ items: [], wishlist: [] });
  });

  it('optimizes Cloudinary URLs (including replacing existing versioned transform segments) and builds srcSet', () => {
    const raw = 'https://res.cloudinary.com/demo/image/upload/v123456/footzi/shoe.png';
    expect(optimizeImageUrl(raw, 400)).toBe(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_400,c_limit/v123456/footzi/shoe.png'
    );

    const alreadyTransformed = 'https://res.cloudinary.com/demo/image/upload/w_1200,q_auto/v123456/footzi/shoe.png';
    expect(optimizeImageUrl(alreadyTransformed, 320)).toBe(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_320,c_limit/v123456/footzi/shoe.png'
    );

    const srcSet = buildImageSrcSet(raw, [280, 400]);
    expect(srcSet).toContain('w_280,c_limit/v123456/footzi/shoe.png 280w');
    expect(srcSet).toContain('w_400,c_limit/v123456/footzi/shoe.png 400w');
    expect(buildImageSrcSet('https://example.com/shoe.png')).toBeUndefined();
  });

  it('deduplicates concurrent syncWithBackend and syncWishlist calls and uses GET when local wishlist is empty', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/api/cart')) {
        return new Promise((resolve) =>
          setTimeout(() => resolve(new Response(JSON.stringify({ items: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } })), 15)
        );
      }
      return new Promise((resolve) =>
        setTimeout(() => resolve(new Response(JSON.stringify({ productIds: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } })), 15)
      );
    });

    await Promise.all([
      useCartStore.getState().syncWithBackend(),
      useCartStore.getState().syncWithBackend(),
      useCartStore.getState().syncWishlist(),
      useCartStore.getState().syncWishlist(),
    ]);

    const cartCalls = fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/cart'));
    const wishCalls = fetchMock.mock.calls.filter(([u]) => String(u).includes('/api/wishlist'));
    expect(cartCalls).toHaveLength(1);
    expect(wishCalls).toHaveLength(1);
    expect(String(wishCalls[0][0])).toBe('/api/wishlist');
    expect(wishCalls[0][1]?.method).toBeUndefined();
  });
});
