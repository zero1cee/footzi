import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRightLeft,
  BarChart3,
  Bell,
  CheckCircle2,
  ClipboardList,
  Factory,
  FileClock,
  Layers,
  LayoutGrid,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShoppingBag,
  Smartphone,
  Tag,
  Truck,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { adminService } from '@/services/adminService';
import { normalizeProduct } from '@/services/productService';
import { useAuthStore } from '@/store/useAuthStore';
import { OrdersPanel } from '@/components/admin/OrdersPanel';
import { CouponsPanel } from '@/components/admin/CouponsPanel';
import { SalesPanel } from '@/components/admin/SalesPanel';
import { CustomersPanel } from '@/components/admin/CustomersPanel';
import { SettingsPanel } from '@/components/admin/SettingsPanel';
import { MobileTabletViewPanel } from '@/components/admin/MobileTabletViewPanel';
import { ProductEditor } from '@/components/admin/ProductEditor';
import { OverviewAnalyticsGrid, OverviewDateFilter } from '@/components/admin/OverviewAnalyticsGrid';
import { InventoryPanel } from '@/components/admin/InventoryPanel';
import { SuppliersPanel } from '@/components/admin/SuppliersPanel';
import { PurchaseOrdersPanel } from '@/components/admin/PurchaseOrdersPanel';
import { LocationsTransfersPanel } from '@/components/admin/LocationsTransfersPanel';
import { ProductsPanel } from '@/components/admin/ProductsPanel';
import { ReturnsPanel } from '@/components/admin/ReturnsPanel';
import { SupplierFulfillmentPanel } from '@/components/admin/SupplierFulfillmentPanel';
import { AuditLogPanel } from '@/components/admin/AuditLogPanel';
import { TeamPanel } from '@/components/admin/TeamPanel';
import { AdminTab } from '@/components/admin/adminUtils';
import { BrandMark } from '@/components/common/BrandMark';
import { useDocumentMeta } from '@/hooks/useDocumentMeta';
import { queryClient } from '@/lib/queryClient';
import { Permission, getRoleLabel, hasPermission } from '@/utils/rbac';

const VALID_TABS: ReadonlySet<AdminTab> = new Set([
  'overview',
  'orders',
  'returns',
  'inventory',
  'purchase_orders',
  'locations',
  'suppliers',
  'suppliers_dropship',
  'products',
  'mobile_view',
  'customers',
  'sales',
  'coupons',
  'audit',
  'team',
  'settings',
]);

const TAB_TITLES: Record<AdminTab, string> = {
  overview: 'Overview',
  orders: 'Orders & Fulfillment',
  returns: 'Returns & Exchanges',
  inventory: 'Variant Inventory Matrix',
  purchase_orders: 'Supplier Purchase Orders',
  locations: 'Locations & Stock Transfers',
  suppliers: 'Supplier Directory',
  suppliers_dropship: 'Agra Dropship Queue',
  products: 'Footwear Catalog',
  mobile_view: 'Mobile/Tablet View',
  customers: 'Customers',
  sales: 'Sales & Reports',
  coupons: 'Coupons & Promotions',
  audit: 'Operational Audit Log',
  team: 'Team & Access Roles',
  settings: 'Settings & Access',
};

const TAB_PERMISSIONS: Record<AdminTab, Permission> = {
  overview: 'analytics:read',
  orders: 'orders:read',
  returns: 'fulfillment:read',
  inventory: 'inventory:read',
  purchase_orders: 'purchase_orders:read',
  locations: 'transfers:read',
  suppliers: 'suppliers:read',
  suppliers_dropship: 'fulfillment:read',
  products: 'catalog:read',
  mobile_view: 'settings:read',
  customers: 'customers:read',
  sales: 'reports:read',
  coupons: 'coupons:read',
  audit: 'audit:read',
  team: 'team:read',
  settings: 'settings:read',
};

const EMPTY_ANALYTICS = {
  metrics: {
    totalRevenue: 0,
    refundedFromPaid: 0,
    totalPaidOrders: 0,
    totalOrdersCount: 0,
    totalProducts: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    activeSupplierOrders: 0,
    totalReturnsCount: 0,
    pendingReturnsCount: 0,
    returnRatePercent: 0,
  },
  lowStockVariants: [],
  recentOrders: [],
};

export const AdminDashboardPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTabRaw = searchParams.get('tab') as AdminTab | null;
  const activeTab: AdminTab = urlTabRaw && VALID_TABS.has(urlTabRaw) ? urlTabRaw : 'overview';

  useDocumentMeta({ title: `${TAB_TITLES[activeTab]} — Footzi Admin`, noindex: true });

  const { token, user } = useAuthStore();
  const userRole = user?.role;
  const isReadOnly = userRole === 'demo_admin';
  const activeToken = token || '';
  const canAccessActiveTab = hasPermission(userRole, TAB_PERMISSIONS[activeTab]);

  const [editingProduct, setEditingProduct] = useState<any | null>(null);
  const [isCreatingProduct, setIsCreatingProduct] = useState(false);

  const [analytics, setAnalytics] = useState<any>(EMPTY_ANALYTICS);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [overviewFilter, setOverviewFilter] = useState<OverviewDateFilter>({
    presetDays: 30,
    from: '',
    to: '',
  });

  const [supplierOrders, setSupplierOrders] = useState<any[]>([]);
  const [, setInventoryList] = useState<any[]>([]);
  const [returnsList, setReturnsList] = useState<any[]>([]);
  const [productsList, setProductsList] = useState<any[]>([]);

  const [salesPeriod, setSalesPeriod] = useState<7 | 30>(7);
  const [salesSeries, setSalesSeries] = useState<{ date: string; revenue: number; orders?: number }[]>([]);
  const [headerSearch, setHeaderSearch] = useState('');
  const [ordersSearch, setOrdersSearch] = useState('');
  const [inventoryPrefill, setInventoryPrefill] = useState<{ locationId?: string; stockState?: string }>({});
  const [poPrefill, setPoPrefill] = useState<{ sku?: string; locationId?: string }>({});
  const [showAlertsMenu, setShowAlertsMenu] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const setActiveTab = useCallback(
    (tab: AdminTab) => {
      setSearchParams(tab === 'overview' ? {} : { tab }, { replace: true });
    },
    [setSearchParams]
  );

  const flash = useCallback((message: string, ms = 3500) => {
    setActionFeedback(message);
    setTimeout(() => setActionFeedback(null), ms);
  }, []);

  const fetchOverviewData = useCallback(
    async (filter: OverviewDateFilter = overviewFilter, periodDays: 7 | 30 = salesPeriod) => {
      const analyticsReq =
        filter.presetDays === 'custom' && filter.from && filter.to
          ? adminService.getAnalytics(activeToken, { from: filter.from, to: filter.to })
          : filter.explicit
            ? adminService.getAnalytics(activeToken, {
                days: filter.presetDays === 'custom' ? 30 : filter.presetDays,
              })
            : adminService.getAnalytics(activeToken);
      const salesReq = hasPermission(userRole, 'reports:read')
        ? filter.presetDays === 'custom' && filter.from && filter.to
          ? adminService.getSalesReport({ from: filter.from, to: filter.to }, activeToken)
          : adminService.getSalesReport(periodDays, activeToken)
        : Promise.resolve(null);

      const [analyticsRes, salesRes] = await Promise.allSettled([analyticsReq, salesReq]);
      if (analyticsRes.status === 'fulfilled' && analyticsRes.value) {
        setAnalytics(analyticsRes.value);
        setAnalyticsError(null);
      } else {
        const msg =
          analyticsRes.status === 'rejected'
            ? analyticsRes.reason?.message || 'Could not load overview analytics'
            : 'Could not load overview analytics';
        setAnalyticsError(msg);
      }

      if (salesRes.status === 'fulfilled' && salesRes.value && Array.isArray(salesRes.value.series)) {
        setSalesSeries(salesRes.value.series);
      }
    },
    [activeToken, overviewFilter, salesPeriod, userRole]
  );

  const fetchAdminData = useCallback(
    async (periodDays: 7 | 30 = salesPeriod, filter: OverviewDateFilter = overviewFilter) => {
      setIsLoading(true);
      try {
        const [supRes, invRes, retRes, catRes] = await Promise.allSettled([
          hasPermission(userRole, 'fulfillment:read') ? adminService.getSupplierOrders(activeToken) : Promise.resolve(null),
          hasPermission(userRole, 'inventory:read') ? adminService.getInventory(activeToken) : Promise.resolve(null),
          hasPermission(userRole, 'fulfillment:read') ? adminService.getReturns(activeToken) : Promise.resolve(null),
          hasPermission(userRole, 'catalog:read') ? adminService.getAllProducts(activeToken) : Promise.resolve(null),
          fetchOverviewData(filter, periodDays),
        ]);

        if (supRes.status === 'fulfilled' && Array.isArray(supRes.value)) {
          setSupplierOrders(supRes.value);
        }
        if (invRes.status === 'fulfilled' && Array.isArray(invRes.value)) {
          setInventoryList(invRes.value);
        }
        if (retRes.status === 'fulfilled' && Array.isArray(retRes.value)) {
          setReturnsList(retRes.value);
        }
        if (catRes.status === 'fulfilled' && catRes.value && Array.isArray(catRes.value.products)) {
          setProductsList(catRes.value.products.map(normalizeProduct));
        }
      } finally {
        setIsLoading(false);
      }
    },
    [activeToken, fetchOverviewData, overviewFilter, salesPeriod, userRole]
  );

  useEffect(() => {
    void fetchAdminData();
  }, [activeToken]);

  const handleChangeSalesPeriod = (days: 7 | 30) => {
    setSalesPeriod(days);
    adminService
      .getSalesReport(days, activeToken)
      .then((res) => {
        if (res && Array.isArray(res.series)) setSalesSeries(res.series);
      })
      .catch(() => {});
  };

  const handleChangeOverviewFilter = (next: OverviewDateFilter) => {
    setOverviewFilter(next);
    if (next.presetDays === 7 || next.presetDays === 30) {
      setSalesPeriod(next.presetDays);
    }
    void fetchOverviewData(next, next.presetDays === 7 || next.presetDays === 30 ? next.presetDays : salesPeriod);
  };

  const firstName = (user?.name || 'Admin').trim().split(' ')[0];
  const queues = analytics.queues || {};
  const pendingAlertsCount =
    (analytics.metrics?.lowStockCount || analytics.lowStockVariants?.length || 0) +
    (analytics.metrics?.pendingReturnsCount || 0) +
    (queues.ordersNeedingRefund || 0);

  const rawNavGroups: {
    group: string;
    items: {
      id: AdminTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
    }[];
  }[] = [
    {
      group: 'Operations',
      items: [
        { id: 'overview', label: 'Overview & Metrics', icon: LayoutGrid },
        { id: 'orders', label: 'Orders', icon: Receipt, badge: queues.ordersAwaitingFulfillment || undefined },
        {
          id: 'returns',
          label: `Returns (${returnsList.length})`,
          icon: RotateCcw,
          badge: analytics.metrics?.pendingReturnsCount > 0 ? analytics.metrics.pendingReturnsCount : undefined,
        },
        { id: 'suppliers_dropship', label: `Dropship (${supplierOrders.length})`, icon: Truck },
      ],
    },
    {
      group: 'Stock & Procurement',
      items: [
        { id: 'inventory', label: 'Inventory Matrix', icon: ShoppingBag },
        { id: 'purchase_orders', label: 'Purchase Orders', icon: ClipboardList, badge: queues.openPurchaseOrders || undefined },
        { id: 'locations', label: 'Locations & Transfers', icon: ArrowRightLeft, badge: queues.transfersAwaitingReceipt || undefined },
        { id: 'suppliers', label: 'Suppliers', icon: Factory },
      ],
    },
    {
      group: 'Merchandising & Insights',
      items: [
        { id: 'products', label: `Catalog (${productsList.length})`, icon: Layers },
        { id: 'mobile_view', label: 'Mobile/Tablet View', icon: Smartphone },
        { id: 'customers', label: 'Customers', icon: Users },
        { id: 'sales', label: 'Sales & Reports', icon: BarChart3 },
        { id: 'coupons', label: 'Coupons', icon: Tag },
      ],
    },
    {
      group: 'Governance',
      items: [
        { id: 'audit', label: 'Audit Log', icon: FileClock },
        { id: 'team', label: 'Team & Roles', icon: Shield },
        { id: 'settings', label: 'Settings', icon: Settings },
      ],
    },
  ];

  const navGroups = rawNavGroups
    .map((grp) => ({
      ...grp,
      items: grp.items.filter((item) => hasPermission(userRole, TAB_PERMISSIONS[item.id])),
    }))
    .filter((grp) => grp.items.length > 0);

  const handleHeaderSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = headerSearch.trim();
    if (!q) return;
    setOrdersSearch(q);
    setActiveTab('orders');
  };

  return (
    <div className="theme-v62-admin bg-white min-h-screen w-full overflow-x-clip py-4 px-2 sm:px-5 lg:px-8">
      <div className="max-w-[1440px] w-full mx-auto bg-[#ECEEEB] rounded-[24px] sm:rounded-[34px] p-3 sm:p-7 flex flex-col lg:flex-row gap-4 sm:gap-6 shadow-[0_8px_40px_rgba(0,0,0,0.04)] min-w-0">
        {/* Responsive Sidebar (Collapsible horizontal nav on small screens, full labeled rail on desktop) */}
        <aside className="w-full min-w-0 lg:w-60 shrink-0 flex flex-col gap-3">
          <div className="flex items-center justify-between lg:justify-start gap-3 px-1">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              aria-label="Footzi Admin Home"
              className="flex items-center gap-2.5 group"
            >
              <span className="w-10 h-10 rounded-2xl bg-[#111311] text-white flex items-center justify-center shrink-0 shadow-sm group-hover:bg-[#3B664A] transition-colors">
                <BrandMark className="w-5 h-5" />
              </span>
              <div className="text-left">
                <span className="block text-sm font-semibold text-[#111311] tracking-tight">Footzi Ops</span>
                <span className="block text-[10px] text-[#6E736D]">Owner Command</span>
              </div>
            </button>

            <Link
              to="/"
              className="lg:hidden text-xs font-medium text-[#181A18] bg-white px-3 py-1.5 rounded-full border border-[#E5E8E3] flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> Storefront
            </Link>
          </div>

          <nav
            aria-label="Admin sections"
            className="w-full min-w-0 bg-white rounded-[24px] p-2.5 shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex lg:flex-col gap-1 overflow-x-auto no-scrollbar"
          >
            {navGroups.map((grp) => (
              <div key={grp.group} className="flex lg:flex-col gap-1 shrink-0 lg:mb-2 last:lg:mb-0">
                <p className="hidden lg:block px-3 pt-1.5 pb-1 text-[10px] uppercase tracking-wider font-semibold text-[#8A928A]">
                  {grp.group}
                </p>
                {grp.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      aria-label={item.label}
                      aria-current={active ? 'page' : undefined}
                      className={`relative flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
                        active
                          ? 'bg-[#111311] text-white shadow-sm'
                          : 'text-[#454A44] hover:text-[#111311] hover:bg-[#F3F5F2]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span
                          className={`min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold flex items-center justify-center ${
                            active ? 'bg-[#3B664A] text-white' : 'bg-[#EAF2EC] text-[#2F6242]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="hidden lg:flex items-center justify-between bg-white rounded-2xl p-3 border border-[#E5E8E3]/70">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#181A18] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                {firstName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#111311] truncate">{user?.name || 'Admin'}</p>
                <p className="text-[10px] text-[#6E736D] truncate">{getRoleLabel(userRole)}</p>
              </div>
            </div>
            <Link
              to="/"
              aria-label="Back to Storefront"
              title="Back to Storefront"
              className="w-8 h-8 rounded-full bg-[#F4F6F3] text-[#6E736D] hover:text-[#181A18] flex items-center justify-center transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 w-full space-y-5">
          {/* Header */}
          <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#181A18]">
                  Hello, {firstName}!
                </h1>
                <span className="text-xs text-[#6E736D] font-medium">· {TAB_TITLES[activeTab]}</span>
                {isReadOnly && (
                  <span className="text-[11px] font-medium text-[#8E6F3E] bg-[#F6EFE2] border border-[#E7D9C6] px-2.5 py-0.5 rounded-full">
                    Read-only demo
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-[#6E736D] mt-0.5">
                Live sales, Delhivery fulfillment, factory POs, and Agra atelier stock · IST (Asia/Kolkata)
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              {hasPermission(userRole, 'orders:read') && (
                <form
                  onSubmit={handleHeaderSearch}
                  className="flex items-center bg-white rounded-full pl-4 pr-1.5 py-1.5 shadow-[0_2px_14px_rgba(0,0,0,0.03)] border border-[#E5E8E3]/70 flex-1 sm:flex-initial min-w-0 w-full sm:w-72"
                >
                  <input
                    type="search"
                    value={headerSearch}
                    onChange={(e) => setHeaderSearch(e.target.value)}
                    placeholder="Search orders, #FZ, customer..."
                    aria-label="Quick search orders"
                    className="bg-transparent text-xs text-[#181A18] placeholder:text-[#888D87] focus:outline-none flex-1 min-w-0 pr-2"
                  />
                  <button
                    type="submit"
                    aria-label="Run order search"
                    className="w-8 h-8 rounded-full bg-[#111311] text-white flex items-center justify-center hover:bg-[#2A2D2A] transition-colors shrink-0"
                  >
                    <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => void fetchAdminData()}
                disabled={isLoading}
                aria-label="Refresh Data"
                title="Refresh Data"
                className="w-10 h-10 rounded-full bg-white text-[#181A18] border border-[#E5E8E3]/70 shadow-[0_2px_14px_rgba(0,0,0,0.03)] flex items-center justify-center hover:bg-[#F7F8F6] transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 text-[#3B664A] ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowAlertsMenu((v) => !v)}
                  aria-label="Notifications"
                  aria-expanded={showAlertsMenu}
                  className="relative w-10 h-10 rounded-full bg-white text-[#181A18] border border-[#E5E8E3]/70 shadow-[0_2px_14px_rgba(0,0,0,0.03)] flex items-center justify-center hover:bg-[#F7F8F6] transition-colors"
                >
                  <Bell className="w-4 h-4" aria-hidden="true" />
                  {pendingAlertsCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D94B3D] text-white text-[10px] font-bold flex items-center justify-center">
                      {pendingAlertsCount}
                    </span>
                  )}
                </button>

                {showAlertsMenu && (
                  <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl border border-[#E5E8E3] shadow-lg p-3 z-30 text-xs space-y-2">
                    <p className="font-semibold text-[#181A18]">Attention Queue</p>
                    {hasPermission(userRole, 'fulfillment:read') && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAlertsMenu(false);
                          setActiveTab('returns');
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-[#F3F5F2] flex justify-between"
                      >
                        <span>Pending Returns</span>
                        <span className="font-semibold text-[#D94B3D]">{analytics.metrics?.pendingReturnsCount || 0}</span>
                      </button>
                    )}
                    {hasPermission(userRole, 'inventory:read') && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAlertsMenu(false);
                          setInventoryPrefill({ stockState: 'low_stock' });
                          setActiveTab('inventory');
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-[#F3F5F2] flex justify-between"
                      >
                        <span>Low Stock Variants</span>
                        <span className="font-semibold text-[#8E6F3E]">
                          {analytics.metrics?.lowStockCount || analytics.lowStockVariants?.length || 0}
                        </span>
                      </button>
                    )}
                    {hasPermission(userRole, 'purchase_orders:read') && (queues.openPurchaseOrders || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAlertsMenu(false);
                          setActiveTab('purchase_orders');
                        }}
                        className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-[#F3F5F2] flex justify-between"
                      >
                        <span>Open Factory POs</span>
                        <span className="font-semibold text-[#3B664A]">{queues.openPurchaseOrders}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </header>

          {isReadOnly && (
            <div className="p-3.5 bg-[#F6EFE2] border border-[#E7D9C6] text-xs text-[#4A3B23] rounded-2xl flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-[#8E6F3E] mt-0.5" aria-hidden="true" />
              <span>
                <strong>Read-only demo.</strong> You can browse every screen, but mutations are blocked on the server and customer / supplier contact details are masked.
              </span>
            </div>
          )}

          {actionFeedback && (
            <div role="status" className="p-3.5 bg-[#E3F2E7] border border-[#B9DFC5] text-[#224B31] text-xs rounded-2xl flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#3B664A]" aria-hidden="true" />
              <span>{actionFeedback}</span>
            </div>
          )}

          {analyticsError && activeTab !== 'overview' && (
            <div role="alert" className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 text-xs rounded-2xl flex items-center justify-between gap-2">
              <span>Live analytics sync error: {analyticsError}</span>
              <Button variant="outline" size="sm" onClick={() => void fetchAdminData()}>
                Retry
              </Button>
            </div>
          )}

          {!canAccessActiveTab ? (
            <div
              role="alert"
              className="bg-white p-6 sm:p-8 rounded-[24px] border border-[#E5E8E3]/80 shadow-[0_4px_24px_rgba(0,0,0,0.03)] space-y-3"
            >
              <div className="flex items-center gap-2.5 text-[#8E6F3E]">
                <ShieldAlert className="w-5 h-5 shrink-0" aria-hidden="true" />
                <h2 className="text-base font-semibold text-[#111311]">
                  Access restricted for {getRoleLabel(userRole)}
                </h2>
              </div>
              <p className="text-xs text-[#454A44] leading-relaxed">
                Your staff role does not include permission to open <strong>{TAB_TITLES[activeTab]}</strong>. Contact an Owner / Super Admin in Team &amp; Roles if your responsibilities have expanded.
              </p>
              <Button size="sm" variant="primary" onClick={() => setActiveTab('overview')}>
                Return to Overview
              </Button>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewAnalyticsGrid
                  analytics={analytics}
                  productsList={productsList}
                  returnsList={returnsList}
                  salesSeries={salesSeries}
                  salesPeriod={salesPeriod}
                  onChangeSalesPeriod={handleChangeSalesPeriod}
                  onNavigate={setActiveTab}
                  analyticsError={analyticsError}
                  onRetryAnalytics={() => void fetchAdminData()}
                  overviewFilter={overviewFilter}
                  onChangeOverviewFilter={handleChangeOverviewFilter}
                  onOpenOrderSearch={(ordNum) => {
                    setOrdersSearch(ordNum);
                    setActiveTab('orders');
                  }}
                  onOpenInventoryFilter={(opts) => {
                    setInventoryPrefill(opts);
                    setActiveTab('inventory');
                  }}
                />
              )}

              {activeTab === 'orders' && (
                <OrdersPanel
                  token={activeToken}
                  isReadOnly={isReadOnly || !hasPermission(userRole, 'orders:manage')}
                  canDelete={!isReadOnly && hasPermission(userRole, 'orders:delete')}
                  onMessage={flash}
                  initialSearch={ordersSearch}
                  locations={analytics.locationSummary}
                />
              )}

              {activeTab === 'returns' && (
                <ReturnsPanel
                  token={activeToken}
                  isReadOnly={isReadOnly || !hasPermission(userRole, 'fulfillment:write')}
                  returnsList={returnsList}
                  setReturnsList={setReturnsList}
                  onRefreshAll={() => fetchAdminData()}
                  onMessage={flash}
                />
              )}

              {activeTab === 'inventory' && (
                <InventoryPanel
                  token={activeToken}
                  isReadOnly={isReadOnly || !hasPermission(userRole, 'inventory:write')}
                  onMessage={flash}
                  initialLocationId={inventoryPrefill.locationId}
                  initialStockState={inventoryPrefill.stockState}
                  onCreatePurchaseOrder={
                    !isReadOnly && hasPermission(userRole, 'purchase_orders:write')
                      ? (sku, locationId) => {
                          setPoPrefill({ sku, locationId });
                          setActiveTab('purchase_orders');
                        }
                      : undefined
                  }
                />
              )}

              {activeTab === 'purchase_orders' && (
                <PurchaseOrdersPanel
                  token={activeToken}
                  isReadOnly={isReadOnly || !hasPermission(userRole, 'purchase_orders:write')}
                  onMessage={flash}
                  prefillSku={poPrefill.sku}
                  prefillLocationId={poPrefill.locationId}
                  onClearPrefill={() => setPoPrefill({})}
                />
              )}

              {activeTab === 'locations' && (
                <LocationsTransfersPanel
                  token={activeToken}
                  isReadOnly={isReadOnly || !hasPermission(userRole, 'transfers:write')}
                  canManageLocations={!isReadOnly && hasPermission(userRole, 'locations:write')}
                  onMessage={flash}
                />
              )}

              {activeTab === 'suppliers' && (
                <SuppliersPanel
                  token={activeToken}
                  isReadOnly={isReadOnly || !hasPermission(userRole, 'suppliers:write')}
                  onMessage={flash}
                />
              )}

              {activeTab === 'suppliers_dropship' && (
                <SupplierFulfillmentPanel
                  token={activeToken}
                  isReadOnly={isReadOnly || !hasPermission(userRole, 'fulfillment:write')}
                  supplierOrders={supplierOrders}
                  setSupplierOrders={setSupplierOrders}
                  onRefreshAll={() => fetchAdminData()}
                  onOpenPurchaseOrders={() => setActiveTab('purchase_orders')}
                  onMessage={flash}
                />
              )}

              {activeTab === 'products' && (
                <ProductsPanel
                  token={activeToken}
                  isReadOnly={isReadOnly || !hasPermission(userRole, 'catalog:write')}
                  productsList={productsList}
                  setProductsList={setProductsList}
                  setInventoryList={setInventoryList}
                  onEditProduct={setEditingProduct}
                  onCreateProduct={() => setIsCreatingProduct(true)}
                  onRefreshAll={() => fetchAdminData()}
                  onMessage={flash}
                />
              )}

              {activeTab === 'mobile_view' && (
                <MobileTabletViewPanel
                  token={activeToken}
                  isReadOnly={isReadOnly || !hasPermission(userRole, 'settings:write')}
                  onMessage={flash}
                />
              )}

              {activeTab === 'customers' && (
                <CustomersPanel
                  token={activeToken}
                  isReadOnly={isReadOnly || !hasPermission(userRole, 'customers:export')}
                  onMessage={flash}
                />
              )}

              {activeTab === 'sales' && <SalesPanel token={activeToken} />}

              {activeTab === 'coupons' && (
                <CouponsPanel
                  token={activeToken}
                  isReadOnly={isReadOnly || !hasPermission(userRole, 'coupons:write')}
                  onMessage={flash}
                />
              )}

              {activeTab === 'audit' && <AuditLogPanel token={activeToken} />}

              {activeTab === 'team' && (
                <TeamPanel
                  token={activeToken}
                  isReadOnly={isReadOnly || !hasPermission(userRole, 'team:write')}
                  currentUserId={user?._id}
                  currentUserEmail={user?.email}
                  onMessage={flash}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsPanel
                  token={activeToken}
                  isReadOnly={isReadOnly || !hasPermission(userRole, 'settings:write')}
                  onMessage={flash}
                />
              )}
            </>
          )}
        </div>
      </div>

      {isCreatingProduct && (
        <ProductEditor
          product={null}
          token={activeToken}
          onClose={() => setIsCreatingProduct(false)}
          onSaved={(saved) => {
            const created = normalizeProduct(saved);
            setProductsList((prev) => [created, ...prev]);
            setIsCreatingProduct(false);
            flash(`"${created.name}" published to the catalogue`, 4000);
            void queryClient.invalidateQueries({ queryKey: ['products'] });
            void queryClient.invalidateQueries({ queryKey: ['product'] });
            void fetchAdminData();
          }}
        />
      )}

      {editingProduct && (
        <ProductEditor
          product={editingProduct}
          token={activeToken}
          onClose={() => setEditingProduct(null)}
          onSaved={(saved) => {
            const updated = normalizeProduct(saved);
            setProductsList((prev) => prev.map((p) => ((p.id || p._id) === updated.id ? updated : p)));
            setEditingProduct(null);
            flash(`"${updated.name}" updated`);
            void queryClient.invalidateQueries({ queryKey: ['products'] });
            void queryClient.invalidateQueries({ queryKey: ['product'] });
            void fetchAdminData();
          }}
        />
      )}
    </div>
  );
};
