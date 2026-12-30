import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AnnouncementBar } from '../components/common/AnnouncementBar';
import { SettingsPanel } from '../components/admin/SettingsPanel';
import { MobileTabletViewPanel } from '../components/admin/MobileTabletViewPanel';
import { PincodeEstimator } from '../components/ui/PincodeEstimator';
import { CheckoutPage } from '../pages/CheckoutPage';
import { OrderReceiptPage } from '../pages/OrderReceiptPage';
import { HeroSection } from '../components/home/HeroSection';
import { NewArrivalsGrid } from '../components/home/NewArrivalsGrid';
import { MainLayout } from '../layouts/MainLayout';
import { DEFAULT_SETTINGS, FEATURED_SHOES_STORAGE_KEY, THEME_STORAGE_KEY, useSettingsStore } from '../store/useSettingsStore';
import { useCartStore } from '../store/useCartStore';
import { MOCK_PRODUCTS } from '../data/mockProducts';

expect.extend(toHaveNoViolations);

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const fail = (status: number, error: string) => ({ ok: false, status, json: async () => ({ error }) });

describe('shop settings on the storefront and in the admin', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    localStorage.clear();
    useSettingsStore.setState({ settings: DEFAULT_SETTINGS });
    useCartStore.setState({ items: [], couponCode: null, coupon: null });
  });
  afterEach(() => vi.unstubAllGlobals());

  describe('the settings store', () => {
    it('starts with the shop\'s usual rules, and adopts what the server says', async () => {
      expect(useSettingsStore.getState().settings).toEqual(DEFAULT_SETTINGS);
      const custom = { ...DEFAULT_SETTINGS, freeShippingThreshold: 2500, shippingFee: 99, returnWindowDays: 10 };
      fetchMock.mockResolvedValue(ok(custom));
      await useSettingsStore.getState().load();
      expect(useSettingsStore.getState().settings).toEqual(custom);
    });

    it('keeps the current rules when the server is unreachable, errors, or answers with nonsense', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('offline'));
      await useSettingsStore.getState().load();
      fetchMock.mockResolvedValueOnce(fail(500, 'boom'));
      await useSettingsStore.getState().load();
      fetchMock.mockResolvedValueOnce(ok({ unexpected: true }));
      await useSettingsStore.getState().load();
      expect(useSettingsStore.getState().settings).toEqual(DEFAULT_SETTINGS);
    });

    it('drives the bag\'s shipping preview', () => {
      useCartStore.getState().addItem(MOCK_PRODUCTS[0], 'UK 8', 'Vintage Tan', '#8C4E28', 1); // 3,899
      expect(useCartStore.getState().getShippingFee()).toBe(0);

      useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, freeShippingThreshold: 5000, shippingFee: 99 } });
      expect(useCartStore.getState().getShippingFee()).toBe(99);
      expect(useCartStore.getState().getTotal()).toBe(MOCK_PRODUCTS[0].price + 99);

      useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, freeShippingThreshold: 0, shippingFee: 99 } });
      expect(useCartStore.getState().getShippingFee()).toBe(0);
    });
  });

  describe('the announcement bar', () => {
    it('shows the label, the message, and the code highlighted where {code} is', () => {
      render(<AnnouncementBar />);
      expect(screen.getByText('Festive Privilege:')).toBeInTheDocument();
      expect(screen.getByText('AGRAFIRST')).toBeInTheDocument();
      expect(screen.getByText(/for 15% off first order/)).toBeInTheDocument();
      expect(screen.getByText(/7-Day Seamless Size Exchanges/)).toBeInTheDocument();
    });

    it('follows the settings: new wording, a different return window, and hiding it altogether', () => {
      useSettingsStore.setState({
        settings: { ...DEFAULT_SETTINGS, returnWindowDays: 14, announcement: { enabled: true, label: 'Sale:', message: 'Take ten percent off with {code} today', code: 'TENNER' } },
      });
      const { rerender } = render(<AnnouncementBar />);
      expect(screen.getByText('Sale:')).toBeInTheDocument();
      expect(screen.getByText('TENNER')).toBeInTheDocument();
      expect(screen.getByText(/14-Day Seamless Size Exchanges/)).toBeInTheDocument();

      useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, announcement: { ...DEFAULT_SETTINGS.announcement, enabled: false } } });
      rerender(<AnnouncementBar />);
      expect(screen.queryByText('AGRAFIRST')).not.toBeInTheDocument();
      expect(screen.queryByText('Festive Privilege:')).not.toBeInTheDocument();
    });

    it('shows a message with no {code} as plain text', () => {
      useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, announcement: { enabled: true, label: '', message: 'Closed on Sunday', code: '' } } });
      render(<AnnouncementBar />);
      expect(screen.getByText('Closed on Sunday')).toBeInTheDocument();
    });
  });

  describe('the settings panel', () => {
    const stored = { ...DEFAULT_SETTINGS };

    it('loads the current values and has no detectable accessibility violations', async () => {
      fetchMock.mockResolvedValue(ok(stored));
      const { container } = render(<SettingsPanel token="t" isReadOnly={false} onMessage={vi.fn()} />);

      expect(await screen.findByLabelText('Free shipping from (₹)')).toHaveValue(1999);
      expect(screen.getByLabelText('Shipping fee (₹)')).toHaveValue(149);
      expect(screen.getByLabelText('Return window (days)')).toHaveValue(7);
      expect(screen.getByLabelText(/cash on delivery/i)).toBeChecked();
      expect(screen.getByText(/free shipping on orders of ₹1,999 or more, otherwise ₹149/i)).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    });

    it('saves what was typed, shows the confirmation, and updates the storefront in this browser', async () => {
      const onMessage = vi.fn();
      const saved = { ...stored, freeShippingThreshold: 2500, shippingFee: 99 };
      fetchMock.mockResolvedValueOnce(ok(stored)).mockResolvedValueOnce(ok({ message: 'Settings saved. They apply to new orders straight away.', settings: saved }));
      render(<SettingsPanel token="secret" isReadOnly={false} onMessage={onMessage} />);

      fireEvent.change(await screen.findByLabelText('Free shipping from (₹)'), { target: { value: '2500' } });
      fireEvent.change(screen.getByLabelText('Shipping fee (₹)'), { target: { value: '99' } });
      fireEvent.click(screen.getByRole('button', { name: /save settings/i }));

      await waitFor(() => expect(onMessage).toHaveBeenCalledWith('Settings saved. They apply to new orders straight away.'));
      const [url, init] = fetchMock.mock.calls[1];
      expect(url).toBe('/api/admin/settings');
      expect(init.method).toBe('PUT');
      expect(init.headers.Authorization).toBe('Bearer secret');
      expect(JSON.parse(init.body)).toMatchObject({ freeShippingThreshold: 2500, shippingFee: 99, orderExpiryMinutes: 30, returnWindowDays: 7 });
      expect(useSettingsStore.getState().settings.freeShippingThreshold).toBe(2500);
    });

    it('shows the server\'s reason and keeps what was typed when a value is refused', async () => {
      fetchMock.mockResolvedValueOnce(ok(stored)).mockResolvedValueOnce(fail(400, 'Hold stock for at most 24 hours'));
      render(<SettingsPanel token="t" isReadOnly={false} onMessage={vi.fn()} />);
      fireEvent.change(await screen.findByLabelText('Hold unpaid orders for (minutes)'), { target: { value: '90' } });
      fireEvent.click(screen.getByRole('button', { name: /save settings/i }));

      expect(await screen.findByRole('alert')).toHaveTextContent(/at most 24 hours/i);
      expect(screen.getByLabelText('Hold unpaid orders for (minutes)')).toHaveValue(90);
    });

    it('previews the bar as you type, and can fill in the starting values', async () => {
      fetchMock.mockResolvedValue(ok(stored));
      render(<SettingsPanel token="t" isReadOnly={false} onMessage={vi.fn()} />);
      fireEvent.change(await screen.findByLabelText('Message'), { target: { value: 'Free gift with {code}' } });
      fireEvent.change(screen.getByLabelText('Coupon code'), { target: { value: 'gift' } });
      const preview = screen.getByLabelText('Preview of the announcement bar');
      expect(preview).toHaveTextContent('Free gift with GIFT');

      fireEvent.click(screen.getByLabelText(/show the bar/i));
      expect(preview).toHaveTextContent('The bar is hidden.');

      fireEvent.click(screen.getByRole('button', { name: /fill in the starting values/i }));
      expect(screen.getByLabelText('Message')).toHaveValue('Use code {code} for 15% off first order');
    });

    it('is read-only for the demo admin', async () => {
      fetchMock.mockResolvedValue(ok(stored));
      render(<SettingsPanel token="t" isReadOnly onMessage={vi.fn()} />);
      expect(await screen.findByLabelText('Shipping fee (₹)')).toBeDisabled();
      expect(screen.getByRole('button', { name: /save settings/i })).toBeDisabled();
    });

    it('toggles Cash on Delivery off and saves codEnabled=false to the server', async () => {
      const onMessage = vi.fn();
      const saved = { ...stored, codEnabled: false };
      fetchMock
        .mockResolvedValueOnce(ok(stored))
        .mockResolvedValueOnce(ok({ message: 'Settings saved. They apply to new orders straight away.', settings: saved }));
      render(<SettingsPanel token="secret" isReadOnly={false} onMessage={onMessage} />);

      const toggle = await screen.findByLabelText(/cash on delivery/i);
      expect(toggle).toBeChecked();
      fireEvent.click(toggle);
      expect(toggle).not.toBeChecked();
      expect(screen.getByText(/off — prepaid only/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /save settings/i }));
      await waitFor(() => expect(onMessage).toHaveBeenCalled());
      const [, init] = fetchMock.mock.calls[1];
      expect(JSON.parse(init.body).codEnabled).toBe(false);
      expect(useSettingsStore.getState().settings.codEnabled).toBe(false);
    });

    it('switches storefront appearance in Admin Settings and reflects it live on HeroSection', async () => {
      const onMessage = vi.fn();
      const saved = { ...stored, storefrontTheme: 'dark_drop' as const };
      fetchMock
        .mockResolvedValueOnce(ok(stored))
        .mockResolvedValueOnce(ok({ message: 'Settings saved. They apply to new orders straight away.', settings: saved }));

      render(<SettingsPanel token="secret" isReadOnly={false} onMessage={onMessage} />);

      const bentoRadio = await screen.findByRole('radio', { name: /design 1 · bento atelier/i });
      const darkDropRadio = screen.getByRole('radio', { name: /design 3 · dark hero drop/i });
      expect(bentoRadio).toHaveAttribute('aria-checked', 'true');
      expect(darkDropRadio).toHaveAttribute('aria-checked', 'false');
      expect(screen.getByRole('link', { name: /view live storefront/i })).toHaveAttribute('href', '/');

      fireEvent.click(darkDropRadio);
      expect(darkDropRadio).toHaveAttribute('aria-checked', 'true');

      fireEvent.click(screen.getByRole('button', { name: /save settings/i }));
      await waitFor(() => expect(onMessage).toHaveBeenCalled());
      expect(JSON.parse(fetchMock.mock.calls[1][1].body).storefrontTheme).toBe('dark_drop');
      expect(useSettingsStore.getState().settings.storefrontTheme).toBe('dark_drop');

      // Live HeroSection responds immediately across themes
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      fetchMock.mockResolvedValue(ok({ products: [] }));
      const { rerender } = render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <HeroSection />
          </MemoryRouter>
        </QueryClientProvider>
      );
      expect(screen.getByRole('heading', { name: /crafted in shadow & patina/i })).toBeInTheDocument();

      useSettingsStore.setState({ settings: { ...stored, storefrontTheme: 'bento' } });
      rerender(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <HeroSection />
          </MemoryRouter>
        </QueryClientProvider>
      );
      expect(screen.getByRole('heading', { name: /the architectural shoe/i })).toBeInTheDocument();

      // Store caches loaded theme in localStorage to prevent first-paint flashes
      fetchMock.mockResolvedValueOnce(ok({ ...DEFAULT_SETTINGS, storefrontTheme: 'dark_drop' }));
      await useSettingsStore.getState().load();
      expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark_drop');

      // Hero spotlight card links anywhere to featured shoe & bottom chip links to alternate shoe
      fetchMock.mockResolvedValueOnce(ok({ products: MOCK_PRODUCTS.slice(0, 2) }));
      const qcHero = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qcHero}>
          <MemoryRouter>
            <HeroSection />
          </MemoryRouter>
        </QueryClientProvider>
      );
      const primaryLink = await screen.findByRole('link', { name: new RegExp(`view ${MOCK_PRODUCTS[0].name}`, 'i') });
      expect(primaryLink).toHaveAttribute('href', `/product/${MOCK_PRODUCTS[0].slug}`);
      const altLink = screen.getByRole('link', { name: new RegExp(`view ${MOCK_PRODUCTS[1].name}`, 'i') });
      expect(altLink).toHaveAttribute('href', `/product/${MOCK_PRODUCTS[1].slug}`);
      const previewBtn = screen.getByRole('button', { name: new RegExp(`preview ${MOCK_PRODUCTS[1].name}`, 'i') });
      fireEvent.click(previewBtn);
      expect(screen.getByRole('button', { name: new RegExp(`preview ${MOCK_PRODUCTS[1].name}`, 'i') })).toHaveAttribute('aria-pressed', 'true');

      // MainLayout applies theme-v62 in bento/dark_drop and omits it in classic
      const { container, rerender: rerenderLayout } = render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <MainLayout />
          </MemoryRouter>
        </QueryClientProvider>
      );
      expect(container.querySelector('.theme-v62')).toBeInTheDocument();
      expect(screen.getByLabelText(/quick search footwear/i)).toBeInTheDocument();

      useSettingsStore.setState({ settings: { ...stored, storefrontTheme: 'classic' } });
      rerenderLayout(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <MainLayout />
          </MemoryRouter>
        </QueryClientProvider>
      );
      expect(container.querySelector('.theme-v62')).not.toBeInTheDocument();
    });

    it('lets admins pick and reorder existing shoes in MobileTabletViewPanel (separate from Settings)', async () => {
      const onMessage = vi.fn();
      const pool = MOCK_PRODUCTS.slice(0, 4);
      const savedIds = [pool[2].id, pool[0].id];
      useSettingsStore.setState({
        settings: {
          ...stored,
          turnstileSiteKey: 'cf-live-key',
          socialLinks: ['https://www.instagram.com/footzi.in/'],
        },
      });
      const { turnstileSiteKey: _tk, socialLinks: _sl, ...serverSettings } = stored;
      fetchMock
        .mockResolvedValueOnce(ok({ ...serverSettings, featuredProductIds: ['stale-archived-id'] }))
        .mockResolvedValueOnce(ok({ products: pool, total: 120, page: 1, totalPages: 2 }))
        .mockResolvedValueOnce(ok({ products: [pool[1]], total: 1, page: 1, totalPages: 1 }))
        .mockResolvedValueOnce(ok({ message: 'Settings saved.', settings: { ...serverSettings, featuredProductIds: savedIds } }));

      const { unmount } = render(
        <MemoryRouter>
          <MobileTabletViewPanel token="secret" isReadOnly={false} onMessage={onMessage} />
        </MemoryRouter>
      );

      expect(await screen.findByRole('heading', { name: 'Mobile/Tablet View' })).toBeInTheDocument();
      fireEvent.click(await screen.findByRole('button', { name: new RegExp(pool[0].name, 'i') }));
      fireEvent.click(screen.getByRole('button', { name: new RegExp(pool[2].name, 'i') }));
      fireEvent.click(screen.getByRole('button', { name: /remove stale-archived-id from homepage/i }));
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`move ${pool[2].name} up`, 'i') }));

      // Searching server must keep already-selected shoes visible with their real names (not "Unavailable shoe")
      fireEvent.change(screen.getByLabelText(/search existing shoes for homepage/i), { target: { value: pool[1].name } });
      fireEvent.click(screen.getByRole('button', { name: /search server/i }));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
      expect(screen.queryByText(/unavailable shoe/i)).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: new RegExp(`move ${pool[2].name} up`, 'i') })).toBeInTheDocument();

      expect(screen.getByText(/unsaved changes/i)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /save layout/i }));
      await waitFor(() => expect(onMessage).toHaveBeenCalled());
      expect(JSON.parse(fetchMock.mock.calls[3][1].body)).toEqual({ featuredProductIds: savedIds });
      expect(useSettingsStore.getState().settings.featuredProductIds).toEqual(savedIds);
      expect(useSettingsStore.getState().settings.turnstileSiteKey).toBe('cf-live-key');
      expect(useSettingsStore.getState().settings.socialLinks).toEqual(['https://www.instagram.com/footzi.in/']);
      expect(JSON.parse(localStorage.getItem(FEATURED_SHOES_STORAGE_KEY) || '[]')).toEqual(savedIds);
      unmount();

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      fetchMock.mockResolvedValue(ok({ products: pool, total: pool.length, page: 1, totalPages: 1 }));
      render(
        <QueryClientProvider client={qc}>
          <MemoryRouter>
            <NewArrivalsGrid />
          </MemoryRouter>
        </QueryClientProvider>
      );
      const headings = await screen.findAllByRole('heading', { level: 3 });
      expect(headings[0]).toHaveTextContent(pool[2].name);
      expect(headings[1]).toHaveTextContent(pool[0].name);
      expect(headings[0].closest('div.flex')).not.toHaveClass('hidden');
      expect(headings[2].closest('div.hidden')).toHaveClass('lg:flex');
    });

    it('updates statutory billing entity details in Admin Settings and reflects them on OrderReceiptPage', async () => {
      const onMessage = vi.fn();
      const customBilling = {
        ...DEFAULT_SETTINGS.billing!,
        companyName: 'CUSTOM HERITAGE FOOTWEAR LLP',
        gstin: '27AAACT2727Q1ZW',
        state: 'Maharashtra',
        stateCode: '27',
        city: 'Mumbai',
        pincode: '400001',
        hsnCode: '6403',
        gstRate: 12,
      };
      const saved = { ...stored, billing: customBilling };
      fetchMock
        .mockResolvedValueOnce(ok(stored))
        .mockResolvedValueOnce(ok({ message: 'Settings saved.', settings: saved }));

      render(<SettingsPanel token="secret" isReadOnly={false} onMessage={onMessage} />);

      fireEvent.change(await screen.findByLabelText('Legal entity name'), { target: { value: 'CUSTOM HERITAGE FOOTWEAR LLP' } });
      fireEvent.change(screen.getByLabelText('GSTIN (optional)'), { target: { value: '27AAACT2727Q1ZW' } });
      fireEvent.change(screen.getByLabelText('GST state code'), { target: { value: '27' } });
      fireEvent.change(screen.getByLabelText('GST rate (%)'), { target: { value: '12' } });
      fireEvent.click(screen.getByRole('button', { name: /save settings/i }));

      await waitFor(() => expect(onMessage).toHaveBeenCalledWith('Settings saved.'));
      expect(JSON.parse(fetchMock.mock.calls[1][1].body).billing).toMatchObject({
        companyName: 'CUSTOM HERITAGE FOOTWEAR LLP',
        gstin: '27AAACT2727Q1ZW',
        stateCode: '27',
        gstRate: 12,
      });

      fetchMock.mockResolvedValueOnce(
        ok({
          _id: 'ord-gst',
          orderNumber: 'FTZ-BOM-100001',
          isGuest: true,
          createdAt: '2026-12-01T10:00:00.000Z',
          orderStatus: 'confirmed',
          paymentStatus: 'paid',
          subtotal: 2240,
          discount: 0,
          shippingFee: 0,
          total: 2240,
          items: [{ sku: 'S1', name: 'Mumbai Loafer', size: 'UK 8', color: 'Tan', quantity: 1, lineTotal: 2240, image: 'x.jpg' }],
          shippingAddress: { name: 'Riya', phone: '9876543210', addressLine: 'Marine Drive', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
          paymentDetails: { method: 'razorpay', gatewayPaymentId: 'pay_gst1' },
        })
      );

      render(
        <MemoryRouter initialEntries={[`/order/ord-gst/receipt#t=${'a1'.repeat(32)}`]}>
          <Routes>
            <Route path="/order/:id/receipt" element={<OrderReceiptPage mode="guest" />} />
          </Routes>
        </MemoryRouter>
      );

      fireEvent.click(await screen.findByRole('button', { name: /tax invoice \(gst\)/i }));
      expect(screen.getByText('CUSTOM HERITAGE FOOTWEAR LLP')).toBeInTheDocument();
      expect(screen.getByText('27AAACT2727Q1ZW')).toBeInTheDocument();
      expect(screen.getByText(/CGST @ 6%/i)).toBeInTheDocument();
      expect(screen.getByText(/SGST @ 6%/i)).toBeInTheDocument();
    });

    it('renders email domain readiness diagnostics and runs an admin test email check', async () => {
      const withEmail = {
        ...stored,
        emailStatus: {
          provider: 'resend' as const,
          configured: true,
          ready: false,
          sandboxOnly: true,
          senderEmail: 'onboarding@resend.dev',
          senderDomain: 'resend.dev',
          issues: ['Resend is using the onboarding@resend.dev sandbox sender.'],
          lastError: null,
        },
      };
      fetchMock
        .mockResolvedValueOnce(ok(withEmail))
        .mockResolvedValueOnce(
          ok({
            message: 'Test email sent to qa@footzi.in via resend.',
            emailStatus: { ...withEmail.emailStatus, ready: true, sandboxOnly: false, issues: [] },
          })
        );

      render(<SettingsPanel token="secret" isReadOnly={false} onMessage={vi.fn()} />);

      expect(await screen.findByText(/Sandbox Only · resend/i)).toBeInTheDocument();
      expect(screen.getByText(/onboarding@resend\.dev sandbox sender/i)).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/test email recipient/i), { target: { value: 'qa@footzi.in' } });
      fireEvent.click(screen.getByRole('button', { name: /send test email/i }));

      expect(await screen.findByRole('status')).toHaveTextContent('Test email sent to qa@footzi.in via resend.');
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/admin/email-test',
        expect.objectContaining({ method: 'POST', body: JSON.stringify({ to: 'qa@footzi.in' }) })
      );
      expect(screen.getByText(/Verified · resend/i)).toBeInTheDocument();
    });

    it('says so when the settings cannot be loaded', async () => {
      fetchMock.mockResolvedValue(fail(500, 'Failed'));
      render(<SettingsPanel token="t" isReadOnly={false} onMessage={vi.fn()} />);
      expect(await screen.findByRole('alert')).toBeInTheDocument();
    });
  });

  describe('Cash on Delivery across storefront & checkout', () => {
    it('reflects COD availability dynamically in the PincodeEstimator', () => {
      localStorage.setItem('footzi_shipping_pincode', '282001');
      useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, codEnabled: true } });
      const { rerender } = render(<PincodeEstimator />);
      expect(screen.getByText(/cash on delivery & prepaid/i)).toBeInTheDocument();

      useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, codEnabled: false } });
      rerender(<PincodeEstimator />);
      expect(screen.getByText(/prepaid only \(upi \/ cards\)/i)).toBeInTheDocument();
      localStorage.clear();
    });

    it('lets customers place a COD order when enabled, and disables COD professionally when turned off', async () => {
      useCartStore.getState().addItem(MOCK_PRODUCTS[0], 'UK 8', 'Vintage Tan', '#8C4E28', 1);
      useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, codEnabled: false } });
      fetchMock.mockImplementation(async (url: string) => {
        if (url === '/api/settings') return ok({ ...DEFAULT_SETTINGS, codEnabled: false });
        return ok({});
      });

      const { rerender } = render(
        <MemoryRouter>
          <CheckoutPage />
        </MemoryRouter>
      );

      const codRadio = await screen.findByRole('radio', { name: /cash on delivery/i });
      expect(codRadio).toBeDisabled();
      expect(screen.getByText(/currently unavailable/i)).toBeInTheDocument();
      expect(screen.getByText(/paused due to high demand/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /pay .* via razorpay/i })).toBeInTheDocument();

      // Enable COD and complete a COD checkout
      fetchMock.mockImplementation(async (url: string) => {
        if (url === '/api/settings') return ok({ ...DEFAULT_SETTINGS, codEnabled: true });
        if (url === '/api/orders/guest') {
          return ok({
            order: { _id: 'cod1', orderNumber: 'FTZ-AGR-909090', total: 3899, trackingNumber: 'DLV-AGR-88888888IN' },
            accessToken: 'a1'.repeat(32),
          });
        }
        return fail(404, 'unexpected ' + url);
      });
      useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, codEnabled: true } });
      rerender(
        <MemoryRouter>
          <CheckoutPage />
        </MemoryRouter>
      );

      fireEvent.click(screen.getByRole('radio', { name: /cash on delivery/i }));
      expect(screen.getByRole('button', { name: /place cod order/i })).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText(/first name/i), { target: { value: 'Asha' } });
      fireEvent.change(screen.getByLabelText(/last name/i), { target: { value: 'Rao' } });
      fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'asha@example.com' } });
      fireEvent.change(screen.getByLabelText(/mobile number/i), { target: { value: '9876543210' } });
      fireEvent.change(screen.getByLabelText(/street address/i), { target: { value: '1 Heritage Road' } });
      fireEvent.change(screen.getByLabelText(/^city/i), { target: { value: 'Agra' } });
      fireEvent.change(screen.getByLabelText(/^state/i), { target: { value: 'Uttar Pradesh' } });
      fireEvent.change(screen.getByLabelText(/pin/i), { target: { value: '282001' } });

      fireEvent.click(screen.getByRole('button', { name: /place cod order/i }));

      await waitFor(() => expect(screen.getByText('FTZ-AGR-909090')).toBeInTheDocument(), { timeout: 3000 });
      expect(screen.getByText(/cash on delivery • atelier crafting initiated/i)).toBeInTheDocument();
      const orderCall = fetchMock.mock.calls.find(([url]) => url === '/api/orders/guest');
      expect(orderCall).toBeTruthy();
      expect(JSON.parse(orderCall![1].body).paymentMethod).toBe('cod');
      expect(fetchMock.mock.calls.some(([url]) => url === '/api/payments/create-order')).toBe(false);
    });
  });
});
