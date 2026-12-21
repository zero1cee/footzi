import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { getIndianStateCode } from '@/lib/utils';
import { ShippingPolicyPage } from '@/pages/ShippingPolicyPage';
import { RefundPolicyPage } from '@/pages/RefundPolicyPage';
import { useDocumentMeta } from '@/hooks/useDocumentMeta';

describe('Phase 2 compliance, policy parity & SEO', () => {
  it('maps all Union Territories accurately and never defaults unknown states to UP (09)', () => {
    expect(getIndianStateCode('Andaman and Nicobar Islands')).toBe('35');
    expect(getIndianStateCode('Dadra and Nagar Haveli and Daman and Diu')).toBe('26');
    expect(getIndianStateCode('Lakshadweep')).toBe('31');
    expect(getIndianStateCode('Puducherry')).toBe('34');
    expect(getIndianStateCode('Uttar Pradesh')).toBe('09');
    expect(getIndianStateCode('Unknown Territory')).toBe('');
  });

  it('ShippingPolicyPage reflects authoritative ₹149 shipping fee from settings store', () => {
    render(
      <MemoryRouter>
        <ShippingPolicyPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/₹149/)).toBeInTheDocument();
    expect(screen.queryByText(/₹99/)).not.toBeInTheDocument();
  });

  it('RefundPolicyPage instructs guests to track by email address matching TrackOrderPage', () => {
    render(
      <MemoryRouter>
        <RefundPolicyPage />
      </MemoryRouter>
    );
    expect(screen.getByText(/email address/i)).toBeInTheDocument();
    expect(screen.queryByText(/order number and phone number/i)).not.toBeInTheDocument();
  });

  it('useDocumentMeta keeps index, follow robots tag when noindex is false', () => {
    const TestMeta = () => {
      useDocumentMeta({ title: 'Footzi Test', noindex: false });
      return null;
    };
    render(<TestMeta />);
    const robots = document.head.querySelector('meta[name="robots"]');
    expect(robots?.getAttribute('content')).toBe('index, follow, max-image-preview:large');
  });
});
