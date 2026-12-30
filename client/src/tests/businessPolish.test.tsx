import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TrustFeatures } from '@/components/home/TrustFeatures';
import { AgraHeritageBanner } from '@/components/home/AgraHeritageBanner';
import { NewArrivalsGrid } from '@/components/home/NewArrivalsGrid';
import { HomePage } from '@/pages/HomePage';
import { FeaturedCollections } from '@/components/home/FeaturedCollections';
import { HeroSection } from '@/components/home/HeroSection';
import { Footer } from '@/components/common/Footer';
import { Navbar } from '@/components/common/Navbar';
import { MainLayout } from '@/layouts/MainLayout';
import { ProductCard } from '@/components/ui/ProductCard';
import { ProductListingPage } from '@/pages/ProductListingPage';
import { AdminDashboardPage } from '@/pages/AdminDashboardPage';
import { useAuthStore } from '@/store/useAuthStore';
import { MOCK_PRODUCTS } from '@/data/mockProducts';
import { optimizeImageUrl } from '@/lib/utils';

const renderWithProviders = (ui: React.ReactElement, initialEntries = ['/']) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
};

describe('Business-Ready Storefront UI/UX Audit & Polish', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: null, token: null, isAuthenticated: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('removes dev/simulation/dropship jargon from TrustFeatures, AgraHeritageBanner, and Footer', () => {
    const { container } = renderWithProviders(
      <>
        <TrustFeatures />
        <AgraHeritageBanner />
        <Footer />
      </>
    );

    const text = container.textContent?.toLowerCase() || '';
    expect(text).not.toContain('dropship');
    expect(text).not.toContain('simulated dispatch');
    expect(text).not.toContain('simulated tracking');
    expect(screen.getAllByText(/Express Courier/i).length).toBeGreaterThanOrEqual(1);
  });

  it('keeps Admin links hidden from public shoppers in Footer and Mobile Navbar', () => {
    renderWithProviders(
      <>
        <Navbar />
        <Footer />
      </>
    );

    expect(screen.queryByText(/Admin & Supplier Portal/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Admin Control Deck/i)).not.toBeInTheDocument();

    const menuBtn = screen.getByLabelText(/open mobile menu/i);
    fireEvent.click(menuBtn);
    expect(screen.queryByText(/Admin Control Panel/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Admin Control Deck/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Sign In \/ Register/i)).toBeInTheDocument();
  });

  it('reveals Admin Control Deck in Footer & Mobile Navbar for authenticated admin accounts', () => {
    useAuthStore.setState({
      isAuthenticated: true,
      token: 'admin-token',
      user: {
        id: 'admin-1',
        name: 'Store Director',
        email: 'director@footzi.in',
        role: 'admin',
        addresses: [],
      },
    });

    renderWithProviders(
      <>
        <Navbar />
        <Footer />
      </>
    );

    expect(screen.getByText(/Admin Control Deck/i)).toBeInTheDocument();

    const menuBtn = screen.getByLabelText(/open mobile menu/i);
    fireEvent.click(menuBtn);
    expect(screen.getAllByText(/Admin Control Deck/i).length).toBeGreaterThanOrEqual(1);
  });

  it('displays actionable AGRAFIRST code in Footer newsletter confirmation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: 'Subscribed', privilegeCode: 'AGRAFIRST', alreadySubscribed: false }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );
    renderWithProviders(<Footer />);
    const emailInput = screen.getByPlaceholderText(/Enter your email address/i);
    fireEvent.change(emailInput, { target: { value: 'patron@footzi.in' } });
    fireEvent.click(screen.getByLabelText(/Subscribe/i));

    expect(await screen.findByText(/Welcome to Footzi Privé/i)).toBeInTheDocument();
    expect(screen.getByText(/AGRAFIRST/)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('ProductCard provides accessible swatch aria-labels and clean fallback when reviewCount is 0', () => {
    const newProduct = {
      ...MOCK_PRODUCTS[0],
      rating: 0,
      reviewCount: 0,
    };

    renderWithProviders(<ProductCard product={newProduct} />);
    expect(screen.getByText(/Atelier Edit/i)).toBeInTheDocument();
    expect(screen.queryByText('(0)')).not.toBeInTheDocument();

    if (newProduct.colors.length > 0) {
      expect(screen.getByLabelText(`Preview ${newProduct.colors[0].name} shade`)).toBeInTheDocument();
    }
  });

  it('ProductListingPage mobile filter drawer includes full parity (Popular Brands, Price Range, Footzi Line, In-Stock)', () => {
    renderWithProviders(<ProductListingPage />);

    const filtersBtn = screen.getByRole('button', { name: /Filters/i });
    fireEvent.click(filtersBtn);

    expect(screen.getByText(/Refine Catalog/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Popular Brands/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/Price Range/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/Footzi Line/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/In-Stock Only/i).length).toBeGreaterThanOrEqual(2);
  });

  it('ProductListingPage derives top 5 popular shoe brands dynamically from the catalog', async () => {
    const sample = [
      { ...MOCK_PRODUCTS[0], id: 'b1', name: 'ADIDAS Torbar Runner' },
      { ...MOCK_PRODUCTS[0], id: 'b2', name: 'ADIDAS Court Classic' },
      { ...MOCK_PRODUCTS[0], id: 'b3', name: 'ADIDAS Cloudfoam' },
      { ...MOCK_PRODUCTS[0], id: 'b4', name: 'RED TAPE Urban Loafer' },
      { ...MOCK_PRODUCTS[0], id: 'b5', name: 'RED TAPE Classic Sneaker' },
      { ...MOCK_PRODUCTS[0], id: 'b6', name: 'Neeman Pure Motion Sneakers' },
      { ...MOCK_PRODUCTS[0], id: 'b7', name: 'Bugatti Leather Derby' },
      { ...MOCK_PRODUCTS[0], id: 'b8', name: 'PUMA Retro High-Top' },
      { ...MOCK_PRODUCTS[0], id: 'b9', name: 'Zara Minimalist Slip-On' },
    ];
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ products: sample, total: sample.length, page: 1, totalPages: 1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    renderWithProviders(<ProductListingPage />);

    const sidebar = document.querySelector('aside') as HTMLElement;
    expect(sidebar).toBeTruthy();
    const { within } = await import('@testing-library/react');
    const panel = within(sidebar);
    expect(await panel.findByRole('button', { name: /ADIDAS/i })).toBeInTheDocument();
    expect(panel.getByRole('button', { name: /RED TAPE/i })).toBeInTheDocument();
    expect(panel.getByRole('button', { name: /Neeman/i })).toBeInTheDocument();
    expect(panel.getByRole('button', { name: /Bugatti/i })).toBeInTheDocument();
    expect(panel.getByRole('button', { name: /PUMA/i })).toBeInTheDocument();
    // 6th brand is excluded to keep the top 5 majority
    expect(panel.queryByRole('button', { name: /Zara/i })).not.toBeInTheDocument();
  });

  it('NewArrivalsGrid shows empty curated message (and never falls back to mock shoes) when all shoes are archived', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ products: [], total: 0, page: 1, totalPages: 1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    renderWithProviders(<NewArrivalsGrid />);

    expect(await screen.findByText(/New silhouettes are being curated/i)).toBeInTheDocument();
    expect(screen.queryByText(MOCK_PRODUCTS[0].name)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sports' }));
    expect(await screen.findByText(/No active sports available right now/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /View All Categories/i })).toBeInTheDocument();
  });

  it('FeaturedCollections and HeroSection reflect 0 availability dynamically when all shoes are archived', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ products: [], total: 0, page: 1, totalPages: 1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    renderWithProviders(
      <>
        <HeroSection />
        <FeaturedCollections />
      </>
    );

    const restockingBadges = await screen.findAllByText(/0 Available • Restocking/i);
    expect(restockingBadges).toHaveLength(4);
    expect(screen.queryByText(/6 Silhouettes/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Featured Masterpiece/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Monolith Court/i)).not.toBeInTheDocument();
  });

  it('FeaturedCollections updates category counts dynamically from active products', async () => {
    const activeSet = [
      { ...MOCK_PRODUCTS[0], id: 'l1', category: 'Sports' },
      { ...MOCK_PRODUCTS[0], id: 'l2', slug: 'loafer-2', name: 'Second Loafer', category: 'Sports' },
      { ...MOCK_PRODUCTS[0], id: 'b1', slug: 'boot-1', name: 'Agra Boot', category: 'Boots' },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ products: activeSet, total: 3, page: 1, totalPages: 1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    renderWithProviders(<FeaturedCollections />);

    expect(await screen.findByText('2 Silhouettes')).toBeInTheDocument();
    expect(screen.getByText('1 Silhouette')).toBeInTheDocument();
    expect(screen.getAllByText(/0 Available • Restocking/i)).toHaveLength(2);
  });

  it('AdminDashboardPage lets admin confirm and permanently delete single or archived styles', async () => {
    useAuthStore.setState({
      user: { id: 'admin-1', name: 'Admin', email: 'admin@footzi.in', role: 'admin' } as any,
      token: 'admin-jwt',
      isAuthenticated: true,
    });

    const activeShoe = { ...MOCK_PRODUCTS[0], _id: 'p-active', id: 'p-active', name: 'Active Derby', isActive: true };
    const oldShoe1 = { ...MOCK_PRODUCTS[0], _id: 'p-old-1', id: 'p-old-1', name: 'Old Archived Oxford', isActive: false };
    const oldShoe2 = { ...MOCK_PRODUCTS[0], _id: 'p-old-2', id: 'p-old-2', name: 'Old Archived Loafer', isActive: false };
    const deleteCalls: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method || 'GET';
      const jsonRes = (body: unknown) =>
        Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));

      if (url.endsWith('/api/admin/analytics')) return jsonRes({ metrics: {}, lowStockVariants: [], recentOrders: [] });
      if (url.endsWith('/api/admin/supplier-orders')) return jsonRes([]);
      if (url.endsWith('/api/admin/inventory')) return jsonRes([]);
      if (url.endsWith('/api/admin/returns')) return jsonRes([]);
      if (url.endsWith('/api/admin/products') && method === 'GET') return jsonRes({ products: [activeShoe, oldShoe1, oldShoe2] });
      if (url.includes('/api/admin/products/') && method === 'DELETE') {
        deleteCalls.push(url);
        return jsonRes({ message: 'Product deleted permanently' });
      }
      return jsonRes({});
    });

    renderWithProviders(<AdminDashboardPage />);

    fireEvent.click(await screen.findByRole('button', { name: /Catalog \(3\)/i }));
    expect(await screen.findByText('Old Archived Oxford')).toBeInTheDocument();

    // Per-row delete asks for inline confirmation before calling DELETE
    fireEvent.click(screen.getByRole('button', { name: 'Delete Old Archived Oxford' }));
    expect(deleteCalls).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await vi.waitFor(() => {
      expect(deleteCalls).toContain('/api/admin/products/p-old-1');
      expect(screen.queryByText('Old Archived Oxford')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Active Derby')).toBeInTheDocument();

    // Bulk Delete Archived (1) clears remaining archived styles
    fireEvent.click(screen.getByRole('button', { name: /Delete Archived \(1\)/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await vi.waitFor(() => {
      expect(deleteCalls).toContain('/api/admin/products/p-old-2');
      expect(screen.queryByText('Old Archived Loafer')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Active Derby')).toBeInTheDocument();
  });

  it('optimizeImageUrl adds responsive Cloudinary format/quality/width transforms cleanly', () => {
    const raw = 'https://res.cloudinary.com/demo/image/upload/v1234/footzi/products/shoe.png';
    expect(optimizeImageUrl(raw, 600)).toBe(
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_600,c_limit/v1234/footzi/products/shoe.png'
    );

    const alreadyOptimized = 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto/v1234/shoe.png';
    expect(optimizeImageUrl(alreadyOptimized, 600)).toBe(alreadyOptimized);
    expect(optimizeImageUrl('/images/placeholder-shoe.svg', 600)).toBe('/images/placeholder-shoe.svg');

    const unsplash = optimizeImageUrl('https://images.unsplash.com/photo-1549298916-b41d501d3772?auto=format&fit=crop&w=1200&q=85', 800);
    expect(unsplash).toContain('w=800');
    expect(unsplash).toContain('fm=webp');
    expect(unsplash).toContain('q=80');
  });

  it('AdminDashboardPage renders v62 overview cards, sales chart, catalog donut, and header search', async () => {
    useAuthStore.setState({
      user: { id: 'admin-1', name: 'Anshul', email: 'admin@footzi.in', role: 'admin' } as any,
      token: 'admin-jwt',
      isAuthenticated: true,
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      const jsonRes = (body: unknown) =>
        Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));

      if (url.endsWith('/api/admin/analytics')) {
        return jsonRes({
          metrics: {
            totalRevenue: 42500,
            refundedFromPaid: 0,
            totalPaidOrders: 8,
            totalOrdersCount: 10,
            totalProducts: 4,
            lowStockCount: 1,
            activeSupplierOrders: 2,
            totalReturnsCount: 1,
            pendingReturnsCount: 1,
            returnRatePercent: 12.5,
          },
          lowStockVariants: [
            { _id: 'lv1', variantSku: 'FTZ-OX-UK8', availableStock: 2, size: 'UK 8', product: { name: 'Taj Oxford' } },
          ],
          recentOrders: [
            {
              _id: 'o1',
              orderNumber: 'FTZ-AGR-771122',
              customerName: 'Asha Rao',
              total: 4499,
              paymentStatus: 'paid',
              paymentDetails: { method: 'cod' },
              createdAt: '2026-12-05T09:00:00.000Z',
            },
          ],
        });
      }
      if (url.includes('/api/admin/reports/sales')) {
        return jsonRes({
          series: [
            { date: '2026-12-03', revenue: 4500, orders: 1 },
            { date: '2026-12-04', revenue: 9000, orders: 2 },
            { date: '2026-12-05', revenue: 14750, orders: 3 },
          ],
        });
      }
      if (url.endsWith('/api/admin/orders') || url.includes('/api/admin/orders?')) {
        return jsonRes({ orders: [], total: 0, totalPages: 1 });
      }
      if (url.endsWith('/api/admin/supplier-orders')) return jsonRes([]);
      if (url.endsWith('/api/admin/inventory')) return jsonRes([]);
      if (url.endsWith('/api/admin/returns')) return jsonRes([]);
      if (url.endsWith('/api/admin/products')) return jsonRes({ products: MOCK_PRODUCTS.slice(0, 3) });
      return jsonRes({});
    });

    renderWithProviders(<AdminDashboardPage />);

    expect(await screen.findByRole('heading', { name: /Hello, Anshul!/i })).toBeInTheDocument();
    expect(screen.getByText('Revenue Kept')).toBeInTheDocument();
    expect(screen.getByText('₹42,500')).toBeInTheDocument();
    expect(screen.getByText('Report Sales')).toBeInTheDocument();
    expect(screen.getByText('Catalog Breakdown')).toBeInTheDocument();
    expect(screen.getByText('Last Transaction')).toBeInTheDocument();
    expect(screen.getByText(/FTZ-AGR-771122/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mobile/Tablet View' })).toBeInTheDocument();

    // Quick search jumps straight to Orders view with query
    fireEvent.change(screen.getByLabelText(/quick search orders/i), { target: { value: 'FTZ-AGR-771122' } });
    fireEvent.click(screen.getByRole('button', { name: /run order search/i }));
    expect(await screen.findByRole('heading', { name: /Customer Orders/i })).toBeInTheDocument();
  });

  it('HomePage surfaces The Curated Collection first on mobile & tablet and NewArrivalsGrid caps mobile/tablet at 2x4 before Explore All', async () => {
    const twelveShoes = Array.from({ length: 12 }, (_, idx) => ({
      ...MOCK_PRODUCTS[0],
      id: `shoe-${idx + 1}`,
      slug: `shoe-${idx + 1}`,
      name: `Shoe Model ${idx + 1}`,
    }));

    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ products: twelveShoes, total: 12, page: 1, totalPages: 1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    renderWithProviders(<HomePage />);

    await screen.findByText('Shoe Model 8');
    const curatedHeading = screen.getByRole('heading', { name: /The Curated Collection/i });
    const heroHeading = screen.getByRole('heading', { level: 1 });
    const curatedSection = curatedHeading.closest('section');
    const curatedWrapper = curatedSection?.parentElement;
    const heroWrapper = heroHeading.closest('section')?.parentElement;

    expect(curatedWrapper?.className).toContain('order-1');
    expect(curatedWrapper?.className).toContain('lg:order-3');
    expect(heroWrapper?.className).toContain('order-2');
    expect(heroWrapper?.className).toContain('lg:order-1');

    const grid = curatedSection?.querySelector('.grid.grid-cols-2.lg\\:grid-cols-3');
    expect(grid).toBeTruthy();
    const cells = Array.from(grid!.children);
    expect(cells).toHaveLength(12);
    expect(cells.slice(0, 8).every((el) => !el.className.includes('hidden'))).toBe(true);
    expect(cells.slice(8).every((el) => el.className.includes('hidden') && el.className.includes('lg:flex'))).toBe(true);
    expect(screen.getByRole('button', { name: /Explore All Footwear Styles/i })).toBeInTheDocument();
  });

  it('MainLayout keeps Navbar directly under root flex container so the floating capsule stays sticky while scrolling', () => {
    const originalScrollY = window.scrollY;
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true, writable: true });

    renderWithProviders(<MainLayout />);

    const header = screen.getByRole('banner');
    expect(header.className).toContain('sticky');
    expect(header.className).toContain('top-0');
    expect(header.className).toContain('print:hidden');
    expect(header.parentElement?.className).toContain('min-h-screen');

    Object.defineProperty(window, 'scrollY', { value: 120, configurable: true, writable: true });
    fireEvent.scroll(window);

    expect(header.className).toContain('bg-transparent');
    expect(header.innerHTML).toContain('backdrop-blur-xl');

    Object.defineProperty(window, 'scrollY', { value: originalScrollY, configurable: true, writable: true });
  });

  it('Navbar pins header to viewport with fixed positioning while mobile menu is open after scrolling', () => {
    const originalScrollY = window.scrollY;
    Object.defineProperty(window, 'scrollY', { value: 420, configurable: true, writable: true });

    renderWithProviders(<Navbar />);
    fireEvent.scroll(window);

    const header = screen.getByRole('banner');
    vi.spyOn(header, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      bottom: 64,
      left: 0,
      right: 390,
      width: 390,
      height: 64,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    const toggle = screen.getByRole('button', { name: /open mobile menu/i });
    fireEvent.click(toggle);

    expect(header.className).toContain('fixed');
    expect(header.className).toContain('inset-x-0');
    expect(header.style.top).toBe('0px');
    expect(header.className).toContain('bg-transparent');
    expect(screen.getByRole('link', { name: 'Track an Order' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /close mobile menu/i }));
    expect(header.className).toContain('sticky');
    expect(header.className).not.toContain('inset-x-0');

    Object.defineProperty(window, 'scrollY', { value: originalScrollY, configurable: true, writable: true });
  });
});
