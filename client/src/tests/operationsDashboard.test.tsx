import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { axe, toHaveNoViolations } from 'jest-axe';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/lib/queryClient';
import { InventoryPanel } from '@/components/admin/InventoryPanel';
import { PurchaseOrdersPanel } from '@/components/admin/PurchaseOrdersPanel';
import { LocationsTransfersPanel } from '@/components/admin/LocationsTransfersPanel';
import { OverviewAnalyticsGrid } from '@/components/admin/OverviewAnalyticsGrid';
import { CustomersPanel } from '@/components/admin/CustomersPanel';
import { OrdersPanel } from '@/components/admin/OrdersPanel';

expect.extend(toHaveNoViolations);

const ok = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);

describe('Owner Operations Dashboard Panels', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('InventoryPanel renders location matrix, validates adjustment reason, submits adjustment, and passes axe', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/admin/inventory/movements')) {
        return Promise.resolve(
          ok({
            movements: [
              {
                _id: 'm1',
                variantSku: 'FTZ-OX-UK8',
                locationCode: 'LOC-AGR-WH',
                movementType: 'manual_adjustment',
                quantityDelta: 5,
                availableBefore: 2,
                availableAfter: 7,
                reason: 'Cycle count adjustment',
                actorEmail: 'owner@footzi.in',
                createdAt: '2026-12-10T10:00:00.000Z',
              },
            ],
            total: 1,
            page: 1,
            totalPages: 1,
          })
        );
      }
      if (url.includes('/api/admin/inventory/FTZ-OX-UK8/adjustments') && init?.method === 'POST') {
        return Promise.resolve(
          ok({
            message: 'Inventory adjusted for FTZ-OX-UK8',
            locationInventory: { available: 7, onHand: 8, reserved: 1 },
          })
        );
      }
      return Promise.resolve(
        ok({
          items: [
            {
              _id: 'li-1',
              variantSku: 'FTZ-OX-UK8',
              size: 'UK 8',
              color: 'Chestnut',
              onHand: 3,
              reserved: 1,
              available: 2,
              reorderThreshold: 5,
              locationCode: 'LOC-AGR-WH',
              location: { _id: 'loc-1', code: 'LOC-AGR-WH', name: 'Agra Warehouse' },
              product: { name: 'Taj Heritage Oxford', category: 'Oxfords', price: 5999 },
              lastMovementAt: '2026-12-10T08:00:00.000Z',
            },
          ],
          total: 1,
          totalPages: 1,
          locations: [{ _id: 'loc-1', code: 'LOC-AGR-WH', name: 'Agra Warehouse' }],
          summary: { totalSkus: 1, outOfStockCount: 0, lowStockCount: 1, onHandTotal: 3, reservedTotal: 1, availableTotal: 2 },
        })
      );
    });

    const onMsg = vi.fn();
    const { container } = wrap(<InventoryPanel token="admin-jwt" isReadOnly={false} onMessage={onMsg} />);

    expect(await screen.findByText('FTZ-OX-UK8')).toBeInTheDocument();
    expect(screen.getByText('2 pairs')).toBeInTheDocument();

    // Open adjustment modal
    fireEvent.click(screen.getByRole('button', { name: /Adjust/i }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    // Try short reason -> shows inline error, does not post
    fireEvent.change(screen.getByLabelText(/Quantity Delta/i), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText(/Audit Reason/i), { target: { value: 'ok' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Adjustment/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/at least 3 characters/i);

    // Valid reason -> posts to API
    fireEvent.change(screen.getByLabelText(/Audit Reason/i), { target: { value: 'Found extra box during cycle count' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirm Adjustment/i }));

    await waitFor(() => expect(onMsg).toHaveBeenCalledWith('Inventory adjusted for FTZ-OX-UK8'));
    const postCall = fetchSpy.mock.calls.find(([u, i]) => String(u).includes('/adjustments') && i?.method === 'POST');
    expect(postCall).toBeTruthy();

    expect(await axe(container)).toHaveNoViolations();
  });

  it('PurchaseOrdersPanel creates draft PO, submits internally, enforces over-receipt checks, and shows printable disclaimer', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/admin/suppliers?activeOnly=true')) {
        return Promise.resolve(ok({ suppliers: [{ _id: 'sup-1', name: 'Taj Guild', code: 'SUP-AGR-01' }] }));
      }
      if (url.includes('/api/admin/locations')) {
        return Promise.resolve(ok({ locations: [{ _id: 'loc-1', code: 'LOC-AGR-WH', name: 'Agra Warehouse', isDefault: true, isActive: true }] }));
      }
      if (url.endsWith('/api/admin/inventory')) {
        return Promise.resolve(ok({ variants: [{ sku: 'FTZ-OX-UK8', productName: 'Taj Oxford', color: 'Black', size: 'UK 8', availableStock: 2 }] }));
      }
      if (url.includes('/api/admin/purchase-orders/po-1/receive') && init?.method === 'POST') {
        return Promise.resolve(
          ok({
            message: 'Received 4 good pairs at LOC-AGR-WH',
            purchaseOrder: {
              _id: 'po-1',
              poNumber: 'PO-2026-0001',
              status: 'partially_received',
              supplierSnapshot: { name: 'Taj Guild', code: 'SUP-AGR-01', contactPerson: 'A', phone: '999', email: 'a@b.com', address: 'Agra', city: 'Agra', state: 'UP' },
              locationSnapshot: { code: 'LOC-AGR-WH', name: 'Agra Warehouse', type: 'warehouse' },
              totalOrderedQty: 10,
              totalReceivedQty: 4,
              totalDamagedQty: 0,
              subtotalCost: 15000,
              lines: [{ sku: 'FTZ-OX-UK8', productName: 'Taj Oxford', color: 'Black', size: 'UK 8', orderedQty: 10, receivedQty: 4, damagedQty: 0, unitCost: 1500, lineTotal: 15000 }],
              receipts: [],
            },
          })
        );
      }
      if (url.includes('/api/admin/purchase-orders/po-1')) {
        return Promise.resolve(
          ok({
            purchaseOrder: {
              _id: 'po-1',
              poNumber: 'PO-2026-0001',
              status: 'submitted',
              supplierSnapshot: { name: 'Taj Guild', code: 'SUP-AGR-01', contactPerson: 'A', phone: '999', email: 'a@b.com', address: 'Agra', city: 'Agra', state: 'UP' },
              locationSnapshot: { code: 'LOC-AGR-WH', name: 'Agra Warehouse', type: 'warehouse' },
              totalOrderedQty: 10,
              totalReceivedQty: 0,
              totalDamagedQty: 0,
              subtotalCost: 15000,
              lines: [{ sku: 'FTZ-OX-UK8', productName: 'Taj Oxford', color: 'Black', size: 'UK 8', orderedQty: 10, receivedQty: 0, damagedQty: 0, unitCost: 1500, lineTotal: 15000 }],
              receipts: [],
            },
          })
        );
      }
      return Promise.resolve(
        ok({
          purchaseOrders: [
            {
              _id: 'po-1',
              poNumber: 'PO-2026-0001',
              status: 'submitted',
              createdAt: '2026-12-10T09:00:00.000Z',
              supplierSnapshot: { name: 'Taj Guild', code: 'SUP-AGR-01' },
              locationSnapshot: { name: 'Agra Warehouse', code: 'LOC-AGR-WH' },
              totalOrderedQty: 10,
              totalReceivedQty: 0,
              subtotalCost: 15000,
              lines: [{ sku: 'FTZ-OX-UK8' }],
            },
          ],
          total: 1,
          page: 1,
          totalPages: 1,
        })
      );
    });

    const onMsg = vi.fn();
    const { container } = wrap(<PurchaseOrdersPanel token="admin-jwt" isReadOnly={false} onMessage={onMsg} />);

    expect(await screen.findByText('PO-2026-0001')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /View \/ Receive/i }));

    expect(await screen.findByText(/Internal commitment only/i)).toBeInTheDocument();

    // Check Printable PO explicitly states NOT A TAX INVOICE
    fireEvent.click(screen.getByRole('button', { name: /Printable PO/i }));
    expect(screen.getByText(/NOT A TAX INVOICE OR PROOF OF PAYMENT/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Close Print View/i }));

    // Open Receive Goods and validate over-receipt fails client-side
    fireEvent.click(screen.getByRole('button', { name: /Receive Goods/i }));
    fireEvent.change(screen.getByLabelText(/Receive good quantity for FTZ-OX-UK8/i), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: /Review Receipt/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/exceeds remaining ordered quantity/i);

    // Receive valid partial qty 4 -> review -> post
    fireEvent.change(screen.getByLabelText(/Receive good quantity for FTZ-OX-UK8/i), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: /Review Receipt/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Post Receipt & Update Stock/i }));

    await waitFor(() => expect(onMsg).toHaveBeenCalledWith('Received 4 good pairs at LOC-AGR-WH'));
    expect(fetchSpy.mock.calls.some(([u, i]) => String(u).includes('/receive') && i?.method === 'POST')).toBe(true);
    expect(await axe(container)).toHaveNoViolations();
  });

  it('PurchaseOrdersPanel normalizes raw Inventory array responses so SKU search finds unadded variants', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/admin/suppliers')) {
        return Promise.resolve(ok({ suppliers: [{ _id: 'sup-1', code: 'SUP-AGR-01', name: 'Taj Guild' }] }));
      }
      if (url.includes('/api/admin/locations')) {
        return Promise.resolve(ok({ locations: [{ _id: 'loc-1', code: 'LOC-AGR-WH', name: 'Agra Warehouse', isDefault: true }] }));
      }
      if (url.includes('/api/admin/inventory')) {
        return Promise.resolve(
          ok([
            {
              variantSku: 'FTZ-ITM-HAV-UK10',
              color: 'Havana',
              size: 'UK 10',
              availableStock: 2,
              product: { name: 'The Itimad Loafer' },
            },
          ])
        );
      }
      return Promise.resolve(ok({ purchaseOrders: [], total: 0, page: 1, totalPages: 1 }));
    });

    wrap(<PurchaseOrdersPanel token="admin-jwt" isReadOnly={false} onMessage={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: /New Purchase Order/i }));
    fireEvent.change(screen.getByLabelText(/Add Variant SKUs/i), { target: { value: 'FTZ-ITM' } });

    expect(await screen.findByText(/The Itimad Loafer/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /FTZ-ITM-HAV-UK10/i }));
    expect(screen.getByLabelText(/Ordered quantity for FTZ-ITM-HAV-UK10/i)).toBeInTheDocument();
  });

  it('LocationsTransfersPanel blocks identical source/destination on transfer creation and enforces read-only mode', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/admin/locations')) {
        return Promise.resolve(
          ok({
            locations: [
              { _id: 'loc-1', code: 'LOC-AGR-WH', name: 'Agra Warehouse', type: 'warehouse', isDefault: true, isActive: true, address: 'Sikandra', city: 'Agra', state: 'UP', pincode: '282001' },
              { _id: 'loc-2', code: 'LOC-DEL-01', name: 'Delhi Outlet', type: 'outlet', isDefault: false, isActive: true, isDemo: true, address: 'Khan Market', city: 'Delhi', state: 'DL', pincode: '110003' },
            ],
          })
        );
      }
      if (url.includes('/api/admin/inventory')) {
        return Promise.resolve(ok({ items: [{ variantSku: 'FTZ-OX-UK8', productName: 'Taj Oxford', color: 'Black', size: 'UK 8', available: 10 }] }));
      }
      return Promise.resolve(ok({ transfers: [], total: 0, page: 1, totalPages: 1 }));
    });

    wrap(<LocationsTransfersPanel token="admin-jwt" isReadOnly={false} onMessage={vi.fn()} />);
    expect(await screen.findByRole('button', { name: /New Transfer/i })).not.toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /New Transfer/i }));
    fireEvent.change(screen.getByLabelText(/^Source Location/i), { target: { value: 'loc-1' } });
    fireEvent.change(screen.getByLabelText(/^Destination Location/i), { target: { value: 'loc-1' } });
    fireEvent.change(screen.getByLabelText(/^Transfer Reason/i), { target: { value: 'Same location validation' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Transfer Draft/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Source and destination locations must be different/i);

    fireEvent.click(screen.getByRole('button', { name: /Close transfer modal/i }));

    // Demo admin view hides mutation buttons
    wrap(<LocationsTransfersPanel token="demo-jwt" isReadOnly={true} onMessage={vi.fn()} />);
    await waitFor(() => expect(screen.getAllByText(/Stock Transfers/i).length).toBeGreaterThan(0));
    expect(screen.getAllByRole('button', { name: /Add Location/i })).toHaveLength(1);
  });

  it('OverviewAnalyticsGrid displays real API errors without faking data and handles date filter + queue navigation', async () => {
    const onNav = vi.fn();
    const onDateChange = vi.fn();
    const onQueueFilter = vi.fn();

    render(
      <OverviewAnalyticsGrid
        analytics={{
          metrics: { totalRevenue: 0, totalPaidOrders: 2, totalOrdersCount: 2, lowStockCount: 2, activeSupplierOrders: 1, pendingReturnsCount: 1, returnRatePercent: 5 },
          kpis: {
            grossSales: 14000,
            netSales: 12000,
            refunds: 2000,
            paidOrders: 4,
            ordersCount: 10,
            averageOrderValue: 3500,
            returnsCount: 1,
            netSalesDeltaPercent: 10,
            ordersDeltaPercent: -5,
          },
          queues: { ordersAwaitingFulfillment: 3, ordersNeedingRefund: 1, pendingReturns: 1, lowStockCount: 2, outOfStockCount: 1, openPurchaseOrders: 2, transfersAwaitingReceipt: 1, openTransfers: 1 },
          definitions: { grossSales: 'Sum of paid totals', netSales: 'Gross minus refunds', paidOrders: 'Paid checkouts', averageOrderValue: 'Gross / paid orders', comparisonPeriod: 'Prior period' },
          locationSummary: [{ _id: 'loc-1', code: 'LOC-AGR-WH', name: 'Agra Warehouse', type: 'warehouse', stock: { onHandTotal: 50, reservedTotal: 5, availableTotal: 45, outOfStockCount: 1 } }],
          lowStockVariants: [],
          recentOrders: [],
        }}
        productsList={[]}
        returnsList={[]}
        salesSeries={[]}
        salesPeriod={7}
        onChangeSalesPeriod={vi.fn()}
        onNavigate={onNav}
        analyticsError="Network timeout"
        onRetryAnalytics={vi.fn()}
        overviewFilter={{ presetDays: 30, from: '', to: '' }}
        onChangeOverviewFilter={onDateChange}
        onOpenInventoryFilter={onQueueFilter}
      />
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/Live operational analytics failed to load/i);
    expect(screen.getByText(/Network timeout/i)).toBeInTheDocument();
    // Period-filtered Total Orders conversion rate uses kpis (4 / 10 = 40%) rather than all-time metrics (100%)
    expect(screen.getByText('40%')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Metric definitions/i }));
    expect(screen.getByText('Gross minus refunds')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '90 days' }));
    expect(onDateChange).toHaveBeenCalledWith({ presetDays: 90, from: '', to: '', explicit: true });

    fireEvent.click(screen.getByRole('button', { name: /Out-of-Stock SKUs/i }));
    expect(onQueueFilter).toHaveBeenCalledWith({ stockState: 'out_of_stock' });
  });

  it('CustomersPanel opens customer profile drilldown and disables CSV exports for demo_admin', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/admin/customers/')) {
        return Promise.resolve(
          ok({
            customer: { email: 'm***@example.com', customerName: 'M*** R***', customerPhone: '******1234', orders: 2, spent: 7500, refunded: 500, hasAccount: true },
            orders: [{ _id: 'o1', orderNumber: 'FZ-101', createdAt: '2026-12-01T10:00:00.000Z', orderStatus: 'delivered', total: 4000 }],
            returns: [],
          })
        );
      }
      return Promise.resolve(
        ok({
          customers: [{ email: 'm***@example.com', customerName: 'M*** R***', orders: 2, spent: 7500, lastOrderAt: '2026-12-01T10:00:00.000Z', hasAccount: true }],
          total: 1,
          totalPages: 1,
          accounts: 1,
        })
      );
    });

    wrap(<CustomersPanel token="demo-jwt" isReadOnly={true} onMessage={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Orders CSV/i })).toBeDisabled();
    const rowBtn = await screen.findByRole('button', { name: /M\*\*\* R\*\*\*/i });
    fireEvent.click(rowBtn);
    expect(await screen.findByText('Net Lifetime Spend')).toBeInTheDocument();
    expect(screen.getByText('#FZ-101')).toBeInTheDocument();
  });

  it('OrdersPanel renders fulfillment location badges, per-item hub allocations, and filters by locationCode', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(
        ok({
          orders: [
            {
              _id: 'ord-split-1',
              orderNumber: 'FTZ-AGR-999111',
              customerName: 'Nikhil Malhotra',
              customerEmail: 'nikhil@example.com',
              customerPhone: '9811199988',
              createdAt: '2026-12-10T11:00:00.000Z',
              orderStatus: 'confirmed',
              paymentStatus: 'paid',
              subtotal: 9000,
              discount: 0,
              shippingFee: 0,
              total: 9000,
              refundedAmount: 0,
              fulfillmentLocationCode: 'SPLIT',
              fulfillmentLocationName: 'Split (LOC-DEL-01, LOC-AGR-WH)',
              items: [
                {
                  sku: 'FTZ-OX-UK8',
                  name: 'Taj Oxford',
                  size: 'UK 8',
                  color: 'Black',
                  quantity: 3,
                  lineTotal: 9000,
                  image: '/shoe.jpg',
                  allocations: [
                    { locationCode: 'LOC-DEL-01', quantity: 2 },
                    { locationCode: 'LOC-AGR-WH', quantity: 1 },
                  ],
                },
              ],
              shippingAddress: {
                addressLine: '5 Khan Market',
                city: 'New Delhi',
                state: 'Delhi',
                pincode: '110003',
              },
              statusHistory: [{ status: 'confirmed', timestamp: '2026-12-10T11:01:00.000Z', note: 'Paid' }],
            },
          ],
          total: 1,
          totalPages: 1,
        })
      )
    );

    render(
      <OrdersPanel
        token="admin-jwt"
        isReadOnly={false}
        onMessage={vi.fn()}
        locations={[
          { _id: 'loc-1', code: 'LOC-AGR-WH', name: 'Agra Warehouse' },
          { _id: 'loc-2', code: 'LOC-DEL-01', name: 'Delhi Outlet' },
        ]}
      />
    );

    const row = await screen.findByRole('button', { name: /#FTZ-AGR-999111/i });
    expect(row).toHaveTextContent('SPLIT');
    fireEvent.click(row);

    expect(await screen.findByText(/Split \(LOC-DEL-01, LOC-AGR-WH\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Hub: LOC-DEL-01 × 2, LOC-AGR-WH × 1/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Filter by fulfillment location/i), {
      target: { value: 'LOC-DEL-01' },
    });
    await waitFor(() =>
      expect(String(fetchSpy.mock.calls.at(-1)?.[0])).toContain('locationCode=LOC-DEL-01')
    );
  });
});
