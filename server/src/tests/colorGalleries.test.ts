import { describe, it, expect } from 'vitest';
import { createProductSchema } from '../validators/productValidators.js';
import { resolveColorImage } from '../utils/productImages.js';

describe('per-colour image galleries (server)', () => {
  it('resolves dedicated colour cover, falling back to imageIndex then product cover', () => {
    const product = {
      images: ['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg'],
      colors: [
        {
          name: 'Ivory White',
          hex: '#F5F3EE',
          imageIndex: 0,
          images: ['https://cdn.example.com/ivory-1.jpg', 'https://cdn.example.com/ivory-2.jpg'],
        },
        {
          name: 'Legacy Tan',
          hex: '#8C4E28',
          imageIndex: 1,
        },
      ],
    };

    expect(resolveColorImage(product, 'Ivory White')).toBe('https://cdn.example.com/ivory-1.jpg');
    expect(resolveColorImage(product, 'Legacy Tan')).toBe('https://cdn.example.com/b.jpg');
    expect(resolveColorImage(product, 'Unknown Shade')).toBe('https://cdn.example.com/a.jpg');
  });

  it('validates per-colour images in createProductSchema', () => {
    const base = {
      name: 'Motion Sneaker',
      description: 'Comfortable everyday leather sneakers.',
      category: 'Sneakers' as const,
      price: 1799,
      images: ['https://cdn.example.com/cover.jpg'],
    };

    const valid = createProductSchema.safeParse({
      ...base,
      colors: [
        {
          name: 'Mocha Brown',
          hex: '#6E422D',
          imageIndex: 0,
          images: ['https://cdn.example.com/mocha-1.jpg', 'https://cdn.example.com/mocha-2.jpg'],
        },
      ],
    });
    expect(valid.success).toBe(true);

    const badUrl = createProductSchema.safeParse({
      ...base,
      colors: [{ name: 'Mocha Brown', hex: '#6E422D', imageIndex: 0, images: ['http://insecure.example.com/x.jpg'] }],
    });
    expect(badUrl.success).toBe(false);

    const tooMany = createProductSchema.safeParse({
      ...base,
      colors: [
        {
          name: 'Mocha Brown',
          hex: '#6E422D',
          imageIndex: 0,
          images: Array.from({ length: 9 }, (_, i) => `https://cdn.example.com/m-${i}.jpg`),
        },
      ],
    });
    expect(tooMany.success).toBe(false);
  });
});
