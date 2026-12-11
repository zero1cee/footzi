import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/lib/queryClient';
import { TeamPanel } from '@/components/admin/TeamPanel';
import { AdminRoute } from '@/components/common/AdminRoute';
import { AdminDashboardPage } from '@/pages/AdminDashboardPage';
import { useAuthStore } from '@/store/useAuthStore';

expect.extend(toHaveNoViolations);

const ok = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('Scoped Staff RBAC UI & Team Management', () => {
  const originalAuth = useAuthStore.getState();

  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      user: { _id: 'u-admin', name: 'Anshul Owner', email: 'admin@footzi.in', role: 'admin' },
      token: 'admin-jwt',
      isAuthenticated: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState(originalAuth);
  });

  it('TeamPanel lists staff, validates & creates a new member, updates a role, protects demo/current session, and passes axe', async () => {
    const members = [
      {
        _id: 'u-admin',
        name: 'Anshul Owner',
        email: 'admin@footzi.in',
        role: 'admin',
        createdAt: '2026-12-01T10:00:00.000Z',
      },
      {
        _id: 'u-demo',
        name: 'Demo Admin',
        email: 'demo-admin@footzi.in',
        role: 'demo_admin',
        createdAt: '2026-12-01T10:00:00.000Z',
      },
      {
        _id: 'u-staff',
        name: 'Kavita Rao',
        email: 'kavita@footzi.in',
        role: 'reports_viewer',
        createdAt: '2026-12-05T10:00:00.000Z',
      },
    ];

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/admin/team') && (!init?.method || init.method === 'GET')) {
        return Promise.resolve(ok({ members: [...members], roles: {} }));
      }
      if (url.endsWith('/api/admin/team') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        const created = {
          _id: 'u-new',
          name: body.name,
          email: body.email,
          role: body.role,
          createdAt: '2026-12-10T10:00:00.000Z',
        };
        members.push(created);
        return Promise.resolve(ok({ message: `Team member ${created.email} added`, member: created }, 201));
      }
      if (url.includes('/api/admin/team/u-staff/role') && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        members[2].role = body.role;
        return Promise.resolve(ok({ message: `Updated kavita@footzi.in`, member: members[2] }));
      }
      return Promise.resolve(ok({}));
    });

    const onMessage = vi.fn();
    const { container } = render(
      <TeamPanel
        token="admin-jwt"
        isReadOnly={false}
        currentUserId="u-admin"
        currentUserEmail="admin@footzi.in"
        onMessage={onMessage}
      />
    );

    expect(await screen.findByText('Kavita Rao')).toBeInTheDocument();
    expect(screen.getByText('Current session')).toBeInTheDocument();
    expect(screen.getByText('Protected demo account')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();

    // Open Add Staff Member modal and test inline validation
    fireEvent.click(screen.getByRole('button', { name: /Add Staff Member/i }));
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/at least 2 characters/i);

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Rohan Mehta' } });
    fireEvent.change(screen.getByLabelText(/Work Email/i), { target: { value: 'rohan@footzi.in' } });
    fireEvent.change(screen.getByLabelText(/Temporary Password/i), { target: { value: 'SecurePass123' } });
    fireEvent.change(screen.getByLabelText(/Assigned Operations Role/i), {
      target: { value: 'inventory_operator' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/admin/team',
        expect.objectContaining({ method: 'POST' })
      )
    );
    expect(await screen.findByText('Rohan Mehta')).toBeInTheDocument();

    // Change Kavita's role to procurement_manager
    const changeBtns = screen.getAllByRole('button', { name: /Change Role/i });
    fireEvent.click(changeBtns[0]);
    fireEvent.change(screen.getByLabelText(/New Role/i), {
      target: { value: 'procurement_manager' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Role Update/i }));

    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/admin/team/u-staff/role',
        expect.objectContaining({ method: 'PATCH' })
      )
    );
  });

  it('AdminRoute allows scoped staff roles into /admin and blocks customers', () => {
    useAuthStore.setState({
      user: { _id: 'u-inv', name: 'Inv Staff', email: 'inv@footzi.in', role: 'inventory_operator' },
      token: 'inv-jwt',
      isAuthenticated: true,
    });

    const { rerender } = render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <div>Staff Ops Deck</div>
              </AdminRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('Staff Ops Deck')).toBeInTheDocument();

    useAuthStore.setState({
      user: { _id: 'u-cust', name: 'Patron', email: 'patron@footzi.in', role: 'customer' },
      token: 'cust-jwt',
      isAuthenticated: true,
    });
    rerender(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route
            path="/admin"
            element={
              <AdminRoute>
                <div>Staff Ops Deck</div>
              </AdminRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.queryByText('Staff Ops Deck')).not.toBeInTheDocument();
    expect(screen.getByText(/Admin Deck Restricted/i)).toBeInTheDocument();
  });

  it('AdminDashboardPage filters nav items & mount APIs for inventory_operator and blocks unauthorized tabs', async () => {
    useAuthStore.setState({
      user: { _id: 'u-inv', name: 'Neha Inventory', email: 'neha@footzi.in', role: 'inventory_operator' },
      token: 'inv-jwt',
      isAuthenticated: true,
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/admin/analytics')) {
        return Promise.resolve(
          ok({
            metrics: { totalRevenue: 0, totalPaidOrders: 0, totalOrdersCount: 0, lowStockCount: 0, pendingReturnsCount: 0 },
            locationSummary: [],
            topVariants: [],
            lowStockVariants: [],
            recentOrders: [],
            recentActivity: [],
            queues: {},
          })
        );
      }
      if (url.includes('/api/admin/inventory')) {
        return Promise.resolve(ok({ items: [], total: 0, totalPages: 1, summary: {}, locations: [] }));
      }
      if (url.includes('/api/admin/products')) {
        return Promise.resolve(ok({ products: [] }));
      }
      return Promise.resolve(ok({ error: `Unexpected fetch to ${url}` }, 403));
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/admin?tab=team']}>
          <Routes>
            <Route path="/admin" element={<AdminDashboardPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Unauthorized direct tab displays Access Restricted instead of firing TeamPanel API
    expect(await screen.findByRole('alert')).toHaveTextContent(/Access restricted for Inventory & Transfer Operator/i);

    // Nav shows permitted sections and omits unpermitted ones
    expect(screen.getByRole('button', { name: /Inventory Matrix/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Locations & Transfers/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Team & Roles/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Customers/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Settings/i })).not.toBeInTheDocument();

    // Ensure barred endpoints were NOT called on mount
    const calledUrls = fetchSpy.mock.calls.map((c) => String(c[0]));
    expect(calledUrls.some((u) => u.includes('/api/admin/team'))).toBe(false);
    expect(calledUrls.some((u) => u.includes('/api/admin/reports/sales'))).toBe(false);
    expect(calledUrls.some((u) => u.includes('/api/admin/returns'))).toBe(false);
  });
});
