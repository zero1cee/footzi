import type { IProduct } from '../models/Product.js';

/** Resolves the thumbnail image for a specific colour variant, falling back to imageIndex or the cover photo. */
export function resolveColorImage(
  product: Pick<IProduct, 'images' | 'colors'>,
  colorName?: string
): string {
  const match = colorName
    ? product.colors?.find((c) => c.name === colorName)
    : undefined;
  if (match?.images && match.images.length > 0 && match.images[0]) {
    return match.images[0];
  }
  if (match && typeof match.imageIndex === 'number' && product.images?.[match.imageIndex]) {
    return product.images[match.imageIndex];
  }
  return product.images?.[0] || '';
}
