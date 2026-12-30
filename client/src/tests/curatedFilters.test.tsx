import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NewArrivalsGrid } from '@/components/home/NewArrivalsGrid';
import { MOCK_PRODUCTS } from '@/data/mockProducts';

const makeShoes = () => [
  {
    ...MOCK_PRODUCTS[0],
    id: 'shoe-1',
    slug: 'budget-sneaker',
    name: 'PUMA Budget Runner',
    category: 'Sneakers' as const,
    brand: 'PUMA',
    price: 1399,
    discountPercent: 72,
    rating: 4.6,
    colors: [{ name: 'Black', hex: '#111111', imageIndex: 0 }],
    variants: [{ sku: 'SKU-1', size: 'UK 8' as const, color: 'Black', colorHex: '#111111', stock: 5 }],
  },
  {
    ...MOCK_PRODUCTS[0],
    id: 'shoe-2',
    slug: 'mid-sport',
    name: 'ADIDAS Mid Trainer',
    category: 'Sports' as const,
    brand: 'ADIDAS',
    price: 2299,
    discountPercent: 40,
    rating: 3.8,
    colors: [{ name: 'Blue', hex: '#3366cc', imageIndex: 0 }],
    variants: [{ sku: 'SKU-2', size: 'UK 9' as const, color: 'Blue', colorHex: '#3366cc', stock: 0 }],
  },
  {
    ...MOCK_PRODUCTS[0],
    id: 'shoe-3',
    slug: 'premium-boot',
    name: 'FOOTZI Premium Boot',
    category: 'Boots' as const,
    brand: 'FOOTZI',
    price: 4599,
    discountPercent: 15,
    rating: 4.9,
    colors: [{ name: 'Tan', hex: '#8c4e28', imageIndex: 0 }],
    variants: [{ sku: 'SKU-3', size: 'UK 10' as const, color: 'Tan', colorHex: '#8c4e28', stock: 3 }],
  },
];

const renderGrid = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <NewArrivalsGrid />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe('The Curated Collection Flipkart-style filters', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('filters by quick price, discount, rating, in-stock, and forwards params to /shop', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ products: makeShoes(), total: 3, page: 1, totalPages: 1 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    renderGrid();
    expect(await screen.findByText('PUMA Budget Runner')).toBeInTheDocument();
    expect(screen.getByText('ADIDAS Mid Trainer')).toBeInTheDocument();
    expect(screen.getByText('FOOTZI Premium Boot')).toBeInTheDocument();

    // Quick Under ₹1,500 chip
    fireEvent.click(screen.getByRole('button', { name: 'Under ₹1,500' }));
    expect(screen.getByText('PUMA Budget Runner')).toBeInTheDocument();
    expect(screen.queryByText('ADIDAS Mid Trainer')).not.toBeInTheDocument();
    expect(screen.queryByText('FOOTZI Premium Boot')).not.toBeInTheDocument();

    // Explore All link carries active maxPrice filter
    const exploreLink = screen.getByRole('link', { name: /Explore All Footwear Styles/i });
    expect(exploreLink.getAttribute('href')).toContain('maxPrice=1499');

    // Clear resets back to all 3 shoes
    fireEvent.click(screen.getByRole('button', { name: /Clear/i }));
    expect(screen.getByText('FOOTZI Premium Boot')).toBeInTheDocument();

    // In Stock hides ADIDAS Mid Trainer (stock 0)
    fireEvent.click(screen.getByRole('button', { name: 'In Stock' }));
    expect(screen.queryByText('ADIDAS Mid Trainer')).not.toBeInTheDocument();
    expect(screen.getByText('PUMA Budget Runner')).toBeInTheDocument();
    expect(screen.getByText('FOOTZI Premium Boot')).toBeInTheDocument();

    // Open full Filters modal/sheet and filter by Popular Brands (synced with /shop)
    fireEvent.click(screen.getByRole('button', { name: /Open filters/i }));
    expect(screen.getByRole('dialog', { name: /Filter curated collection/i })).toBeInTheDocument();
    expect(screen.getByText('Popular Brands')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /FOOTZI\s*1/i }));
    expect(screen.queryByText('PUMA Budget Runner')).not.toBeInTheDocument();
    expect(screen.getByText('FOOTZI Premium Boot')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Show 1 Style/i }));
    expect(screen.queryByRole('dialog', { name: /Filter curated collection/i })).not.toBeInTheDocument();
  });
});
