import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getColorImages, getColorThumbnail, isLightColor } from '../lib/utils';
import { ProductEditor } from '../components/admin/ProductEditor';
import { ProductDetailPage } from '../pages/ProductDetailPage';
import { ProductCard } from '../components/ui/ProductCard';
import { useCartStore } from '../store/useCartStore';
import type { Product } from '../types';

const multiColorProduct: Product = {
  id: 'p-neeman',
  name: 'Neeman Pure Motion Sneakers',
  slug: 'neeman-pure-motion-sneakers',
  subtitle: 'Everyday comfort',
  description: 'A pair of round toe sneakers with cushioned footbed and textured outsole.',
  category: 'Sneakers',
  brand: 'Footzi Atelier',
  price: 1799,
  originalPrice: 3699,
  discountPercent: 51,
  rating: 4.7,
  reviewCount: 0,
  images: ['https://cdn.example.com/ivory-1.jpg', 'https://cdn.example.com/ivory-2.jpg'],
  colors: [
    {
      name: 'Ivory White',
      hex: '#F5F3EE',
      imageIndex: 0,
      images: ['https://cdn.example.com/ivory-1.jpg', 'https://cdn.example.com/ivory-2.jpg'],
    },
    {
      name: 'Mocha Brown',
      hex: '#6E422D',
      imageIndex: 1,
      images: [
        'https://cdn.example.com/mocha-1.jpg',
        'https://cdn.example.com/mocha-2.jpg',
        'https://cdn.example.com/mocha-3.jpg',
      ],
    },
  ],
  sizes: ['UK 10', 'UK 11'],
  variants: [
    { id: 'v1', sku: 'FTZ-NEE-IVO-UK10', size: 'UK 10', color: 'Ivory White', colorHex: '#F5F3EE', stock: 3 },
    { id: 'v2', sku: 'FTZ-NEE-MOC-UK10', size: 'UK 10', color: 'Mocha Brown', colorHex: '#6E422D', stock: 5 },
    { id: 'v3', sku: 'FTZ-NEE-MOC-UK11', size: 'UK 11', color: 'Mocha Brown', colorHex: '#6E422D', stock: 2 },
  ],
  material: 'Full-Grain Leather',
  sole: 'Rubber Cupsole',
  craftsmanshipLocation: 'Handcrafted in Agra, Uttar Pradesh',
  features: ['Cushioned footbed'],
  reviews: [],
};

describe('per-colour image galleries', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    useCartStore.setState({ items: [], isOpen: false });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('resolves dedicated images, falls back to imageIndex, and detects light swatches', () => {
    expect(getColorImages(multiColorProduct, 'Mocha Brown')).toEqual([
      'https://cdn.example.com/mocha-1.jpg',
      'https://cdn.example.com/mocha-2.jpg',
      'https://cdn.example.com/mocha-3.jpg',
    ]);
    expect(getColorThumbnail(multiColorProduct, 'Mocha Brown')).toBe('https://cdn.example.com/mocha-1.jpg');

    const legacy: Product = {
      ...multiColorProduct,
      colors: [{ name: 'Mocha Brown', hex: '#6E422D', imageIndex: 1 }],
    };
    expect(getColorImages(legacy, 'Mocha Brown')).toEqual(legacy.images);
    expect(getColorThumbnail(legacy, 'Mocha Brown')).toBe('https://cdn.example.com/ivory-2.jpg');

    expect(isLightColor('#F5F3EE')).toBe(true);
    expect(isLightColor('#FFFFFF')).toBe(true);
    expect(isLightColor('#6E422D')).toBe(false);
    expect(isLightColor('#111311')).toBe(false);
  });

  it('lets admin attach dedicated photos to a colour in ProductEditor and sends them on save', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ product: { id: 'p-new' } }),
    });
    const onSaved = vi.fn();
    render(<ProductEditor product={null} token="t" onClose={vi.fn()} onSaved={onSaved} />);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Motion Sneaker' } });
    fireEvent.change(screen.getByLabelText('Selling price ₹'), { target: { value: '1799' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Comfortable everyday leather sneakers.' } });
    fireEvent.change(screen.getByLabelText('Image 1 link'), { target: { value: 'https://cdn.example.com/cover.jpg' } });
    fireEvent.change(screen.getByLabelText('Colour 1 name'), { target: { value: 'Ivory White' } });

    fireEvent.click(screen.getByRole('button', { name: /Add a colour/i }));
    fireEvent.change(screen.getByLabelText('Colour 2 name'), { target: { value: 'Mocha Brown' } });
    fireEvent.change(screen.getByLabelText('Colour 2 swatch'), { target: { value: '#6e422d' } });

    const addLinkButtons = screen.getAllByRole('button', { name: /Add link/i });
    fireEvent.click(addLinkButtons[1]);
    fireEvent.change(screen.getByLabelText('Mocha Brown image 1 link'), {
      target: { value: 'https://cdn.example.com/mocha-1.jpg' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: /Add link/i })[1]);
    fireEvent.change(screen.getByLabelText('Mocha Brown image 2 link'), {
      target: { value: 'https://cdn.example.com/mocha-2.jpg' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Publish style/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());

    const sent = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(sent.colors[0]).toEqual({ name: 'Ivory White', hex: '#8C4E28', imageIndex: 0 });
    expect(sent.colors[1]).toEqual({
      name: 'Mocha Brown',
      hex: '#6e422d',
      imageIndex: 0,
      images: ['https://cdn.example.com/mocha-1.jpg', 'https://cdn.example.com/mocha-2.jpg'],
    });
  });

  it('switches the PDP gallery exclusively to Mocha Brown photos and stores the Mocha thumbnail in the cart', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/api/products/neeman-pure-motion-sneakers')) {
        return { ok: true, status: 200, json: async () => multiColorProduct };
      }
      return { ok: true, status: 200, json: async () => ({ products: [] }) };
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/product/neeman-pure-motion-sneakers']}>
          <Routes>
            <Route path="/product/:slug" element={<ProductDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText('1 / 2')).toBeInTheDocument();
    const ivoryBtn = screen.getByRole('button', { name: /Select shade Ivory White/i });
    expect(ivoryBtn.querySelector('svg')).toHaveClass('text-charcoal-950');

    fireEvent.click(screen.getByRole('button', { name: /Select shade Mocha Brown/i }));
    expect(await screen.findByText('1 / 3')).toBeInTheDocument();
    expect(screen.getByAltText(/Mocha Brown.*View 1/i)).toHaveAttribute('src', 'https://cdn.example.com/mocha-1.jpg');
    expect(screen.queryByAltText(/Ivory White.*View 1/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Add to Bag/i }));
    expect(useCartStore.getState().items[0]).toMatchObject({
      color: 'Mocha Brown',
      image: 'https://cdn.example.com/mocha-1.jpg',
    });

    // Desktop thumbnail strip lets shoppers jump directly between angles
    fireEvent.click(screen.getByRole('button', { name: 'Thumbnail view 2' }));
    expect(await screen.findByText('2 / 3')).toBeInTheDocument();
  });

  it('opens PDP pre-selected from ?color= with matching og:image and preserves ?color= from ProductCard', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/api/products/neeman-pure-motion-sneakers')) {
        return { ok: true, status: 200, json: async () => multiColorProduct };
      }
      return { ok: true, status: 200, json: async () => ({ products: [] }) };
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/product/neeman-pure-motion-sneakers?color=Mocha+Brown']}>
          <Routes>
            <Route path="/product/:slug" element={<ProductDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(await screen.findByText('1 / 3')).toBeInTheDocument();
    expect(screen.getByAltText(/Mocha Brown.*View 1/i)).toHaveAttribute('src', 'https://cdn.example.com/mocha-1.jpg');
    expect(document.querySelector('meta[property="og:image"]')).toHaveAttribute(
      'content',
      'https://cdn.example.com/mocha-1.jpg'
    );

    render(
      <MemoryRouter>
        <ProductCard product={multiColorProduct} />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Preview Mocha Brown shade' }));
    const links = screen.getAllByRole('link', { name: /Neeman Pure Motion Sneakers/i });
    expect(links[0]).toHaveAttribute('href', '/product/neeman-pure-motion-sneakers?color=Mocha%20Brown');
  });

  it('supports one-click copy from main gallery to a shade and per-colour price override', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ product: { id: 'p-copy' } }),
    });
    const onSaved = vi.fn();
    render(<ProductEditor product={null} token="t" onClose={vi.fn()} onSaved={onSaved} />);

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Copy Test Shoe' } });
    fireEvent.change(screen.getByLabelText('Selling price ₹'), { target: { value: '1999' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Testing copy-to-shade and price override.' } });
    fireEvent.change(screen.getByLabelText('Image 1 link'), { target: { value: 'https://cdn.example.com/shared-1.jpg' } });
    fireEvent.change(screen.getByLabelText('Colour 1 name'), { target: { value: 'Mocha Brown' } });
    fireEvent.change(screen.getByLabelText('Colour 1 price override'), { target: { value: '2299' } });

    fireEvent.change(screen.getByLabelText('Copy image 1 to shade'), { target: { value: '0' } });
    expect(screen.getByLabelText('Mocha Brown image 1 link')).toHaveValue('https://cdn.example.com/shared-1.jpg');

    fireEvent.click(screen.getByRole('button', { name: /Publish style/i }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());

    const sent = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(sent.colors[0].images).toEqual(['https://cdn.example.com/shared-1.jpg']);
    expect(sent.variants[0].priceOverride).toBe(2299);
  });

  it('keeps legacy ?color= slide index on mount and recalculates Save % from variant priceOverride', async () => {
    const legacyWithOverride: Product = {
      ...multiColorProduct,
      id: 'p-legacy-override',
      slug: 'legacy-override-shoe',
      price: 2000,
      originalPrice: 4000,
      discountPercent: 50,
      images: ['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg'],
      colors: [
        { name: 'Ivory White', hex: '#F5F3EE', imageIndex: 0 },
        { name: 'Mocha Brown', hex: '#6E422D', imageIndex: 1 },
      ],
      variants: [
        { id: 'l1', sku: 'LEG-IVO-10', size: 'UK 10', color: 'Ivory White', colorHex: '#F5F3EE', stock: 3 },
        {
          id: 'l2',
          sku: 'LEG-MOC-10',
          size: 'UK 10',
          color: 'Mocha Brown',
          colorHex: '#6E422D',
          stock: 3,
          priceOverride: 4200,
        },
      ],
    };

    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/api/products/legacy-override-shoe')) {
        return { ok: true, status: 200, json: async () => legacyWithOverride };
      }
      return { ok: true, status: 200, json: async () => ({ products: [] }) };
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/product/legacy-override-shoe?color=Mocha+Brown']}>
          <Routes>
            <Route path="/product/:slug" element={<ProductDetailPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Must remain on slide 2 / 2 (not reset back to 1 / 2) and hide Save 50% when active price >= originalPrice
    expect(await screen.findByText('2 / 2')).toBeInTheDocument();
    expect(screen.queryByText(/Save \d+%/)).not.toBeInTheDocument();

    // Switching to Ivory White (₹2,000 vs ₹4,000) restores Save 50%
    fireEvent.click(screen.getByRole('button', { name: /Select shade Ivory White/i }));
    expect(await screen.findByText('Save 50%')).toBeInTheDocument();
  });
});
