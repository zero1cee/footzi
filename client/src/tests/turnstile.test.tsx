import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ContactUsPage } from '../pages/ContactUsPage';
import { CheckoutPage } from '../pages/CheckoutPage';
import { DEFAULT_SETTINGS, useSettingsStore } from '../store/useSettingsStore';
import { useAuthStore } from '../store/useAuthStore';
import { useCartStore } from '../store/useCartStore';
import { MOCK_PRODUCTS } from '../data/mockProducts';

describe('Optional Cloudflare Turnstile widget integration', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    useAuthStore.setState({ token: null, isAuthenticated: false, user: null });
    useCartStore.setState({ items: [], wishlist: [], couponCode: null, coupon: null });
    useSettingsStore.setState({
      settings: { ...DEFAULT_SETTINGS, turnstileSiteKey: '0x4AAAAAAATestKey' },
    });

    (window as any).turnstile = {
      render: vi.fn((_el: HTMLElement, opts: { callback?: (token: string) => void }) => {
        (window as any).__lastTurnstileCallback = opts.callback;
        return 'widget-1';
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as any).turnstile;
    delete (window as any).__lastTurnstileCallback;
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, turnstileSiteKey: null } });
  });

  it('requires Turnstile verification on ContactUsPage when configured and sends turnstileToken on submit', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ message: 'Logged', reference: 'INQ-TS1234' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    render(<ContactUsPage />);
    expect(screen.getByTestId('turnstile-container')).toBeInTheDocument();
    await waitFor(() => expect((window as any).turnstile.render).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Rohan Mehta' } });
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'rohan@example.com' } });
    fireEvent.change(screen.getByLabelText(/message/i), { target: { value: 'Checking bespoke fitting slots.' } });

    // Submit blocked cleanly before widget callback emits a token
    fireEvent.click(screen.getByRole('button', { name: /submit inquiry to atelier/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/security verification/i);
    expect(fetchMock).not.toHaveBeenCalled();

    // Complete widget verification and resubmit
    act(() => {
      (window as any).__lastTurnstileCallback('cf-token-contact-999');
    });
    fireEvent.click(screen.getByRole('button', { name: /submit inquiry to atelier/i }));

    await waitFor(() => expect(screen.getByText(/INQ-TS1234/i)).toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/contact',
      expect.objectContaining({ method: 'POST' })
    );
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.turnstileToken).toBe('cf-token-contact-999');
  });

  it('requires Turnstile on guest CheckoutPage when configured and skips it for signed-in patrons', async () => {
    useCartStore.getState().addItem(MOCK_PRODUCTS[0], 'UK 8', 'Vintage Tan', '#8C4E28', 1);
    fetchMock.mockImplementation(async (url: string) => {
      if (url === '/api/settings') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ...DEFAULT_SETTINGS, turnstileSiteKey: '0x4AAAAAAATestKey' }),
        };
      }
      if (url === '/api/orders/guest') {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            order: { _id: 'ord-ts', orderNumber: 'FTZ-AGR-777777', total: 3899 },
            accessToken: 'a1'.repeat(32),
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({ error: 'unexpected' }) };
    });

    const { rerender } = render(
      <MemoryRouter>
        <CheckoutPage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('turnstile-container')).toBeInTheDocument();
    await waitFor(() => expect((window as any).turnstile.render).toHaveBeenCalled());

    const type = (label: RegExp, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type(/first name/i, 'Asha');
    type(/last name/i, 'Rao');
    type(/email address/i, 'asha@example.com');
    type(/mobile number/i, '9876543210');
    type(/street address/i, '1 Heritage Road');
    type(/^city/i, 'Agra');
    type(/^state/i, 'Uttar Pradesh');
    type(/pin/i, '282001');
    fireEvent.click(screen.getByRole('radio', { name: /cash on delivery/i }));

    fireEvent.click(screen.getByRole('button', { name: /place cod order/i }));
    expect(screen.getByText(/please complete the security verification check/i)).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/orders/guest')).toBe(false);

    act(() => {
      (window as any).__lastTurnstileCallback('cf-token-guest-555');
    });
    fireEvent.click(screen.getByRole('button', { name: /place cod order/i }));

    await waitFor(() => expect(screen.getByText('FTZ-AGR-777777')).toBeInTheDocument());
    const orderCall = fetchMock.mock.calls.find(([url]) => url === '/api/orders/guest')!;
    const orderBody = JSON.parse(orderCall[1].body);
    expect(orderBody.turnstileToken).toBe('cf-token-guest-555');

    // Signed-in customer should not see Turnstile widget
    useCartStore.getState().addItem(MOCK_PRODUCTS[0], 'UK 8', 'Vintage Tan', '#8C4E28', 1);
    useAuthStore.setState({
      token: 'jwt-member',
      isAuthenticated: true,
      user: { _id: 'u1', name: 'Member User', email: 'member@example.com', role: 'customer' },
    });
    rerender(
      <MemoryRouter>
        <CheckoutPage />
      </MemoryRouter>
    );
    expect(screen.queryByTestId('turnstile-container')).not.toBeInTheDocument();
  });
});
