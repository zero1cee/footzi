import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ShoppingBag,
  Truck,
  ArrowLeft,
  CheckCircle2,
  RotateCcw,
  Plus,
  Layers,
  RefreshCw,
  Eye,
  EyeOff,
  ShieldAlert,
  Tag,
  Pencil,
  Receipt,
  BarChart3,
  Users,
  Settings,
  Trash2,
  Search,
  Bell,
  LayoutGrid,
} from 'lucide-react';
import { formatINR } from '@/lib/utils';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { adminService } from '@/services/adminService';
import { normalizeProduct } from '@/services/productService';
import { useAuthStore } from '@/store/useAuthStore';
import { OrdersPanel } from '@/components/admin/OrdersPanel';
import { CouponsPanel } from '@/components/admin/CouponsPanel';
import { SalesPanel } from '@/components/admin/SalesPanel';
import { CustomersPanel } from '@/components/admin/CustomersPanel';
import { SettingsPanel } from '@/components/admin/SettingsPanel';
import { ProductEditor } from '@/components/admin/ProductEditor';
import { OverviewAnalyticsGrid } from '@/components/admin/OverviewAnalyticsGrid';
import { useDocumentMeta } from '@/hooks/useDocumentMeta';
import { queryClient } from '@/lib/queryClient';

// The next admin actions for a return, following the order the server enforces
const returnActions = (ret: any) => {
  const actions: { status: string; label: string; variant: 'primary' | 'secondary' | 'outline' }[] = [];
  if (ret.status === 'requested') actions.push({ status: 'approved', label: 'Approve', variant: 'secondary' });
  if (ret.status === 'approved') actions.push({ status: 'pickup_scheduled', label: 'Schedule Pickup', variant: 'secondary' });
  if (ret.status === 'pickup_scheduled') actions.push({ status: 'inspected', label: 'Mark Inspected', variant: 'secondary' });
  if (ret.status === 'inspected') {
    actions.push(
      ret.type === 'exchange'
        ? { status: 'replacement_dispatched', label: 'Dispatch Replacement', variant: 'primary' }
        : { status: 'refund_processed', label: 'Process Refund', variant: 'primary' }
    );
  }
  if (['requested', 'approved', 'pickup_scheduled', 'inspected'].includes(ret.status)) {
    actions.push({ status: 'rejected', label: 'Reject', variant: 'outline' });
  }
  return actions;
};

export const AdminDashboardPage: React.FC = () => {
  useDocumentMeta({ title: 'Admin — Footzi', noindex: true });
  const { token, user } = useAuthStore();
  const isReadOnly = user?.role === 'demo_admin';
  const activeToken = token || '';

  const [activeTab, setActiveTab] = useState<
    'overview' | 'sales' | 'orders' | 'customers' | 'suppliers' | 'products' | 'coupons' | 'returns' | 'inventory' | 'settings'
  >('overview');
  const [editingProduct, setEditingProduct] = useState<any | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  const [analytics, setAnalytics] = useState<any>({
    metrics: {
      totalRevenue: 0,
      totalPaidOrders: 0,
      totalOrdersCount: 0,
      totalProducts: 0,
      lowStockCount: 0,
      activeSupplierOrders: 0,
      totalReturnsCount: 0,
      pendingReturnsCount: 0,
      returnRatePercent: 0,
    },
    lowStockVariants: [],
    recentOrders: [],
  });

  const [supplierOrders, setSupplierOrders] = useState<any[]>([]);
  const [inventoryList, setInventoryList] = useState<any[]>([]);
  const [returnsList, setReturnsList] = useState<any[]>([]);
  const [isOfflineFallback, setIsOfflineFallback] = useState(false);

  // Product Management State
  const [productsList, setProductsList] = useState<any[]>([]);
  const [isCreatingProduct, setIsCreatingProduct] = useState(false);
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<string | null>(null);
  const [deletingProductId, setDeletingProductId] = useState<string | null>(null);
  const [confirmClearArchived, setConfirmClearArchived] = useState(false);
  const [clearingArchived, setClearingArchived] = useState(false);
  const [populatingReviews, setPopulatingReviews] = useState(false);

  // Stock edit state
  const [editingSku, setEditingSku] = useState<string | null>(null);
  const [editingStockVal, setEditingStockVal] = useState<number>(0);

  const [salesPeriod, setSalesPeriod] = useState<7 | 30>(7);
  const [salesSeries, setSalesSeries] = useState<{ date: string; revenue: number; orders?: number }[]>([]);
  const [headerSearch, setHeaderSearch] = useState('');
  const [ordersSearch, setOrdersSearch] = useState('');
  const [showAlertsMenu, setShowAlertsMenu] = useState(false);

  const [, setIsLoading] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const fetchAdminData = async (periodDays: 7 | 30 = salesPeriod) => {
    try {
      setIsLoading(true);
      const [analyticsData, supplierData, invData, returnsData, catalogData, salesData] = await Promise.all([
        adminService.getAnalytics(activeToken).catch(() => null),
        adminService.getSupplierOrders(activeToken).catch(() => null),
        adminService.getInventory(activeToken).catch(() => null),
        adminService.getReturns(activeToken).catch(() => null),
        adminService.getAllProducts(activeToken).catch(() => null),
        adminService.getSalesReport(periodDays, activeToken).catch(() => null),
      ]);

      if (analyticsData) {
        setAnalytics(analyticsData);
        setIsOfflineFallback(false);
      } else {
        setIsOfflineFallback(true);
      }
      if (supplierData && Array.isArray(supplierData)) {
        setSupplierOrders(supplierData);
      }
      if (invData && Array.isArray(invData)) {
        setInventoryList(invData);
      }
      if (returnsData && Array.isArray(returnsData)) {
        setReturnsList(returnsData);
      }
      if (catalogData && Array.isArray(catalogData.products)) {
        setProductsList(catalogData.products.map(normalizeProduct));
      } else {
        const { MOCK_PRODUCTS } = await import('@/data/mockProducts');
        setProductsList((prev) => (prev.length > 0 ? prev : MOCK_PRODUCTS));
      }
      if (salesData && Array.isArray(salesData.series)) {
        setSalesSeries(salesData.series);
      }
    } catch {
      setIsOfflineFallback(true);
      const { MOCK_PRODUCTS } = await import('@/data/mockProducts');
      setProductsList((prev) => (prev.length > 0 ? prev : MOCK_PRODUCTS));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAdminData();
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

  // Report the server's answer as it is: an action that was refused must not look like it worked
  const flash = (message: string, ms = 3500) => {
    setActionFeedback(message);
    setTimeout(() => setActionFeedback(null), ms);
  };

  const handleSupplierTransition = async (orderId: string, nextStatus: string) => {
    try {
      await adminService.fulfillSupplierOrder(orderId, nextStatus, undefined, activeToken);
      setConfirmCancelId(null);
      setSupplierOrders((prev) =>
        prev.map((o) => (o._id === orderId ? { ...o, status: nextStatus } : o))
      );
      flash(
        nextStatus === 'cancelled'
          ? 'Supplier order cancelled. The customer was refunded and the stock returned.'
          : `Supplier Order transitioned to ${nextStatus.toUpperCase()}`,
        4500
      );
      if (nextStatus === 'cancelled') void fetchAdminData();
    } catch (err: any) {
      flash(err.message || 'Could not update the supplier order');
    }
  };

  const handleReturnTransition = async (returnId: string, nextStatus: string) => {
    try {
      const res = await adminService.updateReturnStatus(
        returnId,
        nextStatus,
        'Processed by Footzi Fulfillment Operations',
        undefined,
        activeToken
      );
      setReturnsList((prev) =>
        prev.map((r) => (r._id === returnId ? { ...r, ...res.returnRequest, user: r.user, order: r.order } : r))
      );
      flash(`Return Request #${returnId.slice(-6)} updated to ${nextStatus.toUpperCase()}`);
    } catch (err: any) {
      flash(err.message || 'Could not update the return request');
    }
  };

  const handleSaveStock = async (sku: string) => {
    try {
      await adminService.updateInventoryStock(sku, editingStockVal, activeToken);
      setInventoryList((prev) =>
        prev.map((item) =>
          item.variantSku === sku ? { ...item, availableStock: editingStockVal } : item
        )
      );
      setEditingSku(null);
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['product'] });
      flash(`Variant ${sku} stock updated to ${editingStockVal}`, 3000);
    } catch (err: any) {
      setEditingSku(null);
      flash(err.message || 'Could not update stock', 3000);
    }
  };

  const handleToggleProductActive = async (productId: string) => {
    try {
      await adminService.toggleProductActive(productId, activeToken);
      setProductsList((prev) =>
        prev.map((p) => ((p.id || p._id) === productId ? { ...p, isActive: !p.isActive } : p))
      );
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['product'] });
      flash('Product visibility toggled', 3000);
    } catch (err: any) {
      flash(err.message || 'Could not change product visibility', 3000);
    }
  };

  const removeDeletedProductsFromState = (deletedIds: string[]) => {
    const idSet = new Set(deletedIds);
    setProductsList((prev) => prev.filter((p) => !idSet.has(p.id || p._id)));
    setInventoryList((prev) => prev.filter((item) => !idSet.has(item.product?._id || item.product)));
    void queryClient.invalidateQueries({ queryKey: ['products'] });
    void queryClient.invalidateQueries({ queryKey: ['product'] });
  };

  const handleDeleteProduct = async (productId: string, productName: string) => {
    setDeletingProductId(productId);
    try {
      await adminService.deleteProduct(productId, activeToken);
      removeDeletedProductsFromState([productId]);
      setConfirmDeleteProductId(null);
      flash(`Deleted "${productName}" permanently`, 3000);
    } catch (err: any) {
      flash(err.message || 'Could not delete product', 4000);
    } finally {
      setDeletingProductId(null);
    }
  };

  const handleDeleteArchivedProducts = async () => {
    const archivedIds = productsList
      .filter((p) => p.isActive === false)
      .map((p) => p.id || p._id)
      .filter(Boolean);
    if (archivedIds.length === 0) return;

    setClearingArchived(true);
    const deleted: string[] = [];
    let lastError: string | null = null;
    for (const id of archivedIds) {
      try {
        await adminService.deleteProduct(id, activeToken);
        deleted.push(id);
      } catch (err: any) {
        lastError = err.message || 'Could not delete one or more archived styles';
      }
    }
    if (deleted.length > 0) {
      removeDeletedProductsFromState(deleted);
    }
    setConfirmClearArchived(false);
    setClearingArchived(false);
    if (lastError && deleted.length < archivedIds.length) {
      flash(`Deleted ${deleted.length} of ${archivedIds.length} archived styles. ${lastError}`, 5000);
    } else {
      flash(`Deleted ${deleted.length} archived style${deleted.length === 1 ? '' : 's'} permanently`, 3000);
    }
  };

  const handlePopulateReviews = async (refreshSeeded = false) => {
    setPopulatingReviews(true);
    try {
      const res = await adminService.populateProductReviews(activeToken, refreshSeeded);
      await fetchAdminData();
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['product'] });
      flash(res.message, 3500);
    } catch (err: any) {
      flash(err.message || 'Could not populate reviews', 3500);
    } finally {
      setPopulatingReviews(false);
    }
  };

  const firstName = (user?.name || 'Admin').trim().split(' ')[0];
  const pendingAlertsCount =
    (analytics.metrics.lowStockCount || analytics.lowStockVariants?.length || 0) +
    (analytics.metrics.pendingReturnsCount || 0);

  const navItems: {
    id: typeof activeTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    section: 'main' | 'utility';
  }[] = [
    { id: 'overview', label: 'Overview & Metrics', icon: LayoutGrid, section: 'main' },
    { id: 'sales', label: 'Sales', icon: BarChart3, section: 'main' },
    { id: 'orders', label: 'Orders', icon: Receipt, section: 'main' },
    { id: 'customers', label: 'Customers', icon: Users, section: 'main' },
    { id: 'suppliers', label: `Dropship Fulfillment (${supplierOrders.length})`, icon: Truck, section: 'main' },
    { id: 'products', label: `Catalog (${productsList.length})`, icon: Layers, section: 'main' },
    { id: 'coupons', label: 'Coupons', icon: Tag, section: 'main' },
    {
      id: 'returns',
      label: `Size Exchanges & Returns (${returnsList.length})`,
      icon: RotateCcw,
      badge: analytics.metrics.pendingReturnsCount > 0 ? analytics.metrics.pendingReturnsCount : undefined,
      section: 'main',
    },
    { id: 'inventory', label: 'Variant Inventory Matrix', icon: ShoppingBag, section: 'main' },
    { id: 'settings', label: 'Settings', icon: Settings, section: 'utility' },
  ];

  const handleHeaderSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = headerSearch.trim();
    if (!q) return;
    setOrdersSearch(q);
    setActiveTab('orders');
  };

  return (
    <div className="theme-v62-admin bg-white min-h-screen py-4 px-2 sm:px-5 lg:px-8">
      <div className="max-w-[1380px] mx-auto bg-[#ECEEEB] rounded-[28px] sm:rounded-[34px] p-4 sm:p-7 flex flex-col md:flex-row gap-5 sm:gap-7 shadow-[0_8px_40px_rgba(0,0,0,0.04)]">
        {/* Left Floating Capsule Icon Rail (Haven v62) */}
        <aside className="md:w-[68px] shrink-0 flex flex-row md:flex-col items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            aria-label="Footzi Admin Home"
            title="Overview & Metrics"
            className="w-11 h-11 flex items-center justify-center shrink-0 hover:scale-105 transition-transform"
          >
            {/* 22-ray Forest Green Starburst Emblem */}
            <svg viewBox="0 0 64 64" className="w-9 h-9" aria-hidden="true">
              {Array.from({ length: 22 }, (_, i) => (
                <line
                  key={i}
                  x1="32"
                  y1="32"
                  x2="32"
                  y2="6"
                  stroke="#3B664A"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  transform={`rotate(${(i * 360) / 22} 32 32)`}
                />
              ))}
            </svg>
          </button>

          <nav
            aria-label="Admin sections"
            className="bg-white rounded-full px-2 py-1.5 md:py-3 md:px-1.5 shadow-[0_4px_20px_rgba(0,0,0,0.04)] flex flex-row md:flex-col items-center gap-1 overflow-x-auto no-scrollbar min-w-0 flex-1 max-w-full md:justify-between"
          >
            <div className="flex flex-row md:flex-col items-center gap-1">
              {navItems
                .filter((item) => item.section === 'main')
                .map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      aria-label={item.label}
                      aria-current={active ? 'page' : undefined}
                      title={item.label}
                      className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-all shrink-0 ${
                        active
                          ? 'bg-[#111311] text-white shadow-sm'
                          : 'text-[#6E736D] hover:text-[#181A18] hover:bg-[#F3F5F2]'
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px]" />
                      {item.badge !== undefined && (
                        <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#D94B3D] text-white text-[9px] font-bold flex items-center justify-center">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>

            <div className="flex flex-row md:flex-col items-center gap-1 pl-1 md:pl-0 md:pt-4 border-l md:border-l-0 md:border-t border-[#ECEEEB]">
              {navItems
                .filter((item) => item.section === 'utility')
                .map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      aria-label={item.label}
                      aria-current={active ? 'page' : undefined}
                      title={item.label}
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition-all shrink-0 ${
                        active
                          ? 'bg-[#111311] text-white shadow-sm'
                          : 'text-[#6E736D] hover:text-[#181A18] hover:bg-[#F3F5F2]'
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px]" />
                    </button>
                  );
                })}
            </div>
          </nav>

          <div className="hidden md:flex flex-col items-center gap-2.5 pt-1">
            <Link
              to="/"
              aria-label="Back to Storefront"
              title="Back to Storefront"
              className="w-10 h-10 rounded-full bg-white text-[#6E736D] hover:text-[#181A18] shadow-sm flex items-center justify-center transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div
              title={user?.email || 'Admin'}
              className="w-10 h-10 rounded-full bg-[#181A18] text-white text-xs font-semibold flex items-center justify-center shadow-sm"
            >
              {firstName.charAt(0).toUpperCase()}
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 space-y-6">
          {/* Top Greeting + Search Capsule Header */}
          <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl sm:text-[30px] font-semibold tracking-tight text-[#181A18]">
                  Hello, {firstName}!
                </h1>
                {isReadOnly && (
                  <span className="text-[11px] font-medium text-[#8E6F3E] bg-[#F6EFE2] border border-[#E7D9C6] px-2.5 py-0.5 rounded-full">
                    Read-only demo
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-[#6E736D] mt-0.5">
                Explore live sales, Delhivery fulfillment, and inventory across your Agra atelier
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <form
                onSubmit={handleHeaderSearch}
                className="flex items-center bg-white rounded-full pl-4 pr-1.5 py-1.5 shadow-[0_2px_14px_rgba(0,0,0,0.03)] border border-[#E5E8E3]/70 flex-1 sm:flex-initial min-w-0 w-full sm:w-72"
              >
                <input
                  type="search"
                  value={headerSearch}
                  onChange={(e) => setHeaderSearch(e.target.value)}
                  placeholder="Search orders, name, email..."
                  aria-label="Quick search orders"
                  className="bg-transparent text-xs text-[#181A18] placeholder:text-[#888D87] focus:outline-none flex-1 min-w-0 pr-2"
                />
                <button
                  type="submit"
                  aria-label="Run order search"
                  className="w-8 h-8 rounded-full bg-[#111311] text-white flex items-center justify-center hover:bg-[#2A2D2A] transition-colors shrink-0"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
              </form>

              <button
                type="button"
                onClick={() => fetchAdminData()}
                aria-label="Refresh Data"
                title="Refresh Data"
                className="w-10 h-10 rounded-full bg-white text-[#181A18] border border-[#E5E8E3]/70 shadow-[0_2px_14px_rgba(0,0,0,0.03)] flex items-center justify-center hover:bg-[#F7F8F6] transition-colors"
              >
                <RefreshCw className="w-4 h-4 text-[#3B664A]" />
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowAlertsMenu((v) => !v)}
                  aria-label="Notifications"
                  aria-expanded={showAlertsMenu}
                  className="relative w-10 h-10 rounded-full bg-white text-[#181A18] border border-[#E5E8E3]/70 shadow-[0_2px_14px_rgba(0,0,0,0.03)] flex items-center justify-center hover:bg-[#F7F8F6] transition-colors"
                >
                  <Bell className="w-4 h-4" />
                  {pendingAlertsCount > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D94B3D] text-white text-[10px] font-bold flex items-center justify-center">
                      {pendingAlertsCount}
                    </span>
                  )}
                </button>

                {showAlertsMenu && (
                  <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl border border-[#E5E8E3] shadow-lg p-3 z-30 text-xs space-y-2">
                    <p className="font-semibold text-[#181A18]">Attention Queue</p>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAlertsMenu(false);
                        setActiveTab('returns');
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-[#F3F5F2] flex justify-between"
                    >
                      <span>Pending Returns</span>
                      <span className="font-semibold text-[#D94B3D]">{analytics.metrics.pendingReturnsCount || 0}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAlertsMenu(false);
                        setActiveTab('inventory');
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-[#F3F5F2] flex justify-between"
                    >
                      <span>Low Stock Variants</span>
                      <span className="font-semibold text-[#8E6F3E]">{analytics.metrics.lowStockCount || analytics.lowStockVariants?.length || 0}</span>
                    </button>
                  </div>
                )}
              </div>

              <Link
                to="/"
                className="md:hidden text-xs font-medium text-[#181A18] bg-white px-3 py-2 rounded-full border border-[#E5E8E3] flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Storefront
              </Link>
            </div>
          </header>

          {/* Action feedback & alerts */}
          {isReadOnly && (
            <div className="p-3.5 bg-[#F6EFE2] border border-[#E7D9C6] text-xs text-[#4A3B23] rounded-2xl flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-[#8E6F3E] mt-0.5" />
              <span>
                <strong>Read-only demo.</strong> You can browse every screen, but changes are disabled and customer
                contact details are masked.
              </span>
            </div>
          )}

          {actionFeedback && (
            <div className="p-3.5 bg-[#E3F2E7] border border-[#B9DFC5] text-[#224B31] text-xs rounded-2xl flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#3B664A]" />
              <span>{actionFeedback}</span>
            </div>
          )}

          {isOfflineFallback && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 text-xs rounded-2xl flex items-center justify-between gap-2">
              <span>The dashboard figures could not be loaded. Check your connection and refresh.</span>
              <Button variant="outline" size="sm" onClick={() => fetchAdminData()}>
                Retry
              </Button>
            </div>
          )}

          {/* Tab 1: Overview & Metrics (Haven v62 Grid) */}
          {activeTab === 'overview' && (
            <OverviewAnalyticsGrid
              analytics={analytics}
              productsList={productsList}
              returnsList={returnsList}
              salesSeries={salesSeries}
              salesPeriod={salesPeriod}
              onChangeSalesPeriod={handleChangeSalesPeriod}
              onNavigate={setActiveTab}
            />
          )}

        {/* Tab 2: Dropship Fulfillment Pipeline */}
        {activeTab === 'suppliers' && (
          <div className="bg-white p-6 sm:p-8 rounded-[24px] border border-[#E5E8E3]/80 shadow-[0_4px_24px_rgba(0,0,0,0.03)] space-y-6">
            <div>
              <h3 className="text-lg font-semibold text-[#181A18]">
                Agra Artisan Dropshipping Simulation Pipeline
              </h3>
              <p className="text-xs text-charcoal-500 mt-1">
                Automated workflow: Customer purchase → Supplier order (SUP-AGR-01) → Crafting/Lasting → Delhivery dispatch → Doorstep delivery.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-ivory-300 text-charcoal-500 uppercase tracking-wider text-[10px]">
                    <th className="p-3">Customer Order</th>
                    <th className="p-3">Supplier Ref</th>
                    <th className="p-3">Silhouette / Size</th>
                    <th className="p-3">Wholesale Cost (55%)</th>
                    <th className="p-3">Workflow State</th>
                    <th className="p-3">Courier Logistics</th>
                    <th className="p-3 text-right">Workflow Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ivory-200 text-charcoal-800">
                  {supplierOrders.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-charcoal-500">
                        No dropship supplier orders queued yet. Complete an order through Checkout to dispatch a job to Agra Guild `SUP-AGR-01`.
                      </td>
                    </tr>
                  ) : (
                    supplierOrders.map((sOrder) => (
                      <tr key={sOrder._id} className="hover:bg-ivory-50/50">
                        <td className="p-3 font-mono font-medium">{sOrder.customerOrderNumber}</td>
                        <td className="p-3 font-mono text-sand-700">{sOrder.supplierOrderNumber}</td>
                        <td className="p-3">
                          {sOrder.items?.map((it: any, i: number) => (
                            <div key={i} className="mb-0.5">
                              <p className="font-medium">{it.name}</p>
                              <p className="text-[10px] text-charcoal-500">{it.size} • {it.color}</p>
                            </div>
                          ))}
                        </td>
                        <td className="p-3 font-semibold text-charcoal-900">
                          {formatINR(sOrder.totalWholesaleCost)}
                        </td>
                        <td className="p-3">
                          <Badge
                            variant={
                              sOrder.status === 'delivered'
                                ? 'default'
                                : sOrder.status === 'shipped'
                                ? 'sand'
                                : 'outline'
                            }
                          >
                            {sOrder.status}
                          </Badge>
                        </td>
                        <td className="p-3">
                          <p className="font-mono text-xs text-charcoal-900">{sOrder.trackingNumber || 'Pending'}</p>
                          <p className="text-[10px] text-charcoal-500">{sOrder.carrier}</p>
                        </td>
                        <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                          {sOrder.status === 'accepted' && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleSupplierTransition(sOrder._id, 'processing')}
                            >
                              Start Lasting
                            </Button>
                          )}
                          {sOrder.status === 'processing' && (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => handleSupplierTransition(sOrder._id, 'shipped')}
                            >
                              Mark Shipped
                            </Button>
                          )}
                          {sOrder.status === 'shipped' && (
                            <Button
                              variant="sand"
                              size="sm"
                              onClick={() => handleSupplierTransition(sOrder._id, 'delivered')}
                            >
                              Confirm Delivered
                            </Button>
                          )}
                          {['accepted', 'processing'].includes(sOrder.status) &&
                            (confirmCancelId === sOrder._id ? (
                              <span className="inline-flex items-center gap-1.5 text-[11px] text-red-700">
                                Refund the customer and cancel?
                                <button onClick={() => handleSupplierTransition(sOrder._id, 'cancelled')} className="font-semibold underline">Yes, cancel</button>
                                <button onClick={() => setConfirmCancelId(null)} className="text-charcoal-600 underline">Keep</button>
                              </span>
                            ) : (
                              <Button variant="outline" size="sm" disabled={isReadOnly} onClick={() => setConfirmCancelId(sOrder._id)}>
                                Cancel & Refund
                              </Button>
                            ))}
                          {sOrder.status === 'cancelled' && (
                            <span className="text-[11px] text-charcoal-500 font-semibold">Cancelled</span>
                          )}
                          {sOrder.status === 'delivered' && (
                            <span className="text-[11px] text-emerald-700 font-semibold flex items-center justify-end gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Fulfillment Complete
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'sales' && <SalesPanel token={activeToken} />}
        {activeTab === 'settings' && <SettingsPanel token={activeToken} isReadOnly={isReadOnly} onMessage={flash} />}
        {activeTab === 'customers' && <CustomersPanel token={activeToken} isReadOnly={isReadOnly} onMessage={flash} />}
        {activeTab === 'orders' && <OrdersPanel token={activeToken} isReadOnly={isReadOnly} onMessage={flash} initialSearch={ordersSearch} />}
        {activeTab === 'coupons' && <CouponsPanel token={activeToken} isReadOnly={isReadOnly} onMessage={flash} />}

        {/* Tab 3: Footwear Catalog Management */}
        {activeTab === 'products' && (
          <div className="bg-white p-6 sm:p-8 rounded-[24px] border border-[#E5E8E3]/80 shadow-[0_4px_24px_rgba(0,0,0,0.03)] space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#ECEEEB] pb-4">
              <div>
                <h3 className="text-lg font-semibold text-[#181A18]">
                  Footwear Catalog & Styles ({productsList.length})
                </h3>
                <p className="text-xs text-charcoal-500 mt-0.5">
                  Manage active silhouettes, Cloudinary imagery, and pricing.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {productsList.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    isLoading={populatingReviews}
                    disabled={isReadOnly}
                    onClick={() =>
                      handlePopulateReviews(
                        !productsList.some((p) => (!p.reviews || p.reviews.length === 0) && (p.reviewCount || 0) === 0)
                      )
                    }
                    className="flex items-center gap-1.5"
                  >
                    {productsList.some((p) => (!p.reviews || p.reviews.length === 0) && (p.reviewCount || 0) === 0)
                      ? `Populate Reviews (${productsList.filter((p) => (!p.reviews || p.reviews.length === 0) && (p.reviewCount || 0) === 0).length})`
                      : 'Shuffle Reviews (5–9)'}
                  </Button>
                )}
                {productsList.some((p) => p.isActive === false) && (
                  confirmClearArchived ? (
                    <span className="inline-flex items-center gap-2 text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-1.5 rounded-xs">
                      Delete all {productsList.filter((p) => p.isActive === false).length} archived styles?
                      <button
                        type="button"
                        onClick={handleDeleteArchivedProducts}
                        disabled={clearingArchived}
                        className="font-semibold underline disabled:opacity-50"
                      >
                        {clearingArchived ? 'Deleting…' : 'Confirm'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearArchived(false)}
                        className="text-charcoal-600 underline"
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isReadOnly}
                      onClick={() => setConfirmClearArchived(true)}
                      className="flex items-center gap-1.5 text-red-700 border-red-200 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete Archived ({productsList.filter((p) => p.isActive === false).length})
                    </Button>
                  )
                )}
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setIsCreatingProduct(true)}
                  className="flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" /> Add New Footwear Style
                </Button>
              </div>
            </div>

            {/* Products Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-ivory-300 text-charcoal-500 uppercase tracking-wider text-[10px]">
                    <th className="p-3">Silhouette</th>
                    <th className="p-3">Category</th>
                    <th className="p-3">Price</th>
                    <th className="p-3">Discount</th>
                    <th className="p-3">Sizes</th>
                    <th className="p-3">Visibility</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ivory-200 text-charcoal-800">
                  {productsList.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-charcoal-500">
                        No footwear styles in the catalog yet. Click &ldquo;Add New Footwear Style&rdquo; above to add one.
                      </td>
                    </tr>
                  ) : (
                    productsList.map((product) => {
                      const productId = product.id || product._id;
                      const isConfirmingDelete = confirmDeleteProductId === productId;
                      return (
                        <tr key={productId} className="hover:bg-ivory-50/50">
                          <td className="p-3 flex items-center gap-3">
                            <img decoding="async" loading="lazy"
                              src={product.images ? product.images[0] : ''}
                              alt={product.name}
                              className="w-10 h-10 object-contain rounded-xl border border-[#DFE3DC] bg-[#F4F6F3] p-0.5"
                            />
                            <div>
                              <p className="font-semibold text-charcoal-900">{product.name}</p>
                              <p className="text-[10px] text-charcoal-500">{product.brand || 'Footzi Atelier'}</p>
                            </div>
                          </td>
                          <td className="p-3">{product.category}</td>
                          <td className="p-3 font-semibold text-charcoal-900">
                            {formatINR(product.price)}
                          </td>
                          <td className="p-3">
                            <Badge variant="sand">-{product.discountPercent}%</Badge>
                          </td>
                          <td className="p-3 text-[11px] text-charcoal-600">
                            {Array.isArray(product.sizes) ? product.sizes.join(', ') : 'UK 6–11'}
                          </td>
                          <td className="p-3">
                            <Badge variant={product.isActive !== false ? 'default' : 'outline'}>
                              {product.isActive !== false ? 'Active' : 'Archived'}
                            </Badge>
                          </td>
                          <td className="p-3 text-right whitespace-nowrap">
                            {isConfirmingDelete ? (
                              <span className="inline-flex items-center gap-2 text-[11px] text-red-700">
                                Delete permanently?
                                <button
                                  type="button"
                                  onClick={() => handleDeleteProduct(productId, product.name)}
                                  disabled={deletingProductId === productId}
                                  className="font-semibold underline disabled:opacity-50"
                                >
                                  {deletingProductId === productId ? 'Deleting…' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteProductId(null)}
                                  className="text-charcoal-600 underline"
                                >
                                  Cancel
                                </button>
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setEditingProduct(product)}
                                  disabled={isReadOnly}
                                  className="p-1.5 hover:bg-ivory-200 text-charcoal-600 hover:text-charcoal-900 rounded-xs transition-colors disabled:opacity-40"
                                  title="Edit product"
                                  aria-label={`Edit ${product.name}`}
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleProductActive(productId)}
                                  disabled={isReadOnly}
                                  className="p-1.5 hover:bg-ivory-200 text-charcoal-600 hover:text-charcoal-900 rounded-xs transition-colors disabled:opacity-40"
                                  title="Toggle Catalog Visibility"
                                  aria-label={`Toggle visibility for ${product.name}`}
                                >
                                  {product.isActive !== false ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4 text-charcoal-400" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteProductId(productId)}
                                  disabled={isReadOnly}
                                  className="p-1.5 hover:bg-red-50 text-charcoal-500 hover:text-red-700 rounded-xs transition-colors disabled:opacity-40"
                                  title="Delete product permanently"
                                  aria-label={`Delete ${product.name}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 4: Size Exchanges & Returns */}
        {activeTab === 'returns' && (
          <div className="bg-white p-6 sm:p-8 rounded-[24px] border border-[#E5E8E3]/80 shadow-[0_4px_24px_rgba(0,0,0,0.03)] space-y-6">
            <div>
              <h3 className="text-lg font-semibold text-[#181A18]">
                Customer Size Exchanges & Returns Center
              </h3>
              <p className="text-xs text-charcoal-500 mt-1">
                Review patron exchange requests, schedule Delhivery reverse pickups, and dispatch replacements.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-ivory-300 text-charcoal-500 uppercase tracking-wider text-[10px]">
                    <th className="p-3">Return Ref</th>
                    <th className="p-3">Customer</th>
                    <th className="p-3">Silhouette & Requested Swap</th>
                    <th className="p-3">Reason</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Reverse Courier</th>
                    <th className="p-3 text-right">Fulfillment Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ivory-200 text-charcoal-800">
                  {returnsList.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-charcoal-500">
                        No active size exchange or return requests.
                      </td>
                    </tr>
                  ) : (
                    returnsList.map((ret) => (
                      <tr key={ret._id} className="hover:bg-ivory-50/50">
                        <td className="p-3 font-mono font-medium">{ret.returnNumber}</td>
                        <td className="p-3">
                          <p className="font-semibold text-charcoal-900">{ret.user?.name || 'Footzi Patron'}</p>
                          <p className="text-[10px] text-charcoal-500">{ret.user?.email || 'patron@footzi.in'}</p>
                        </td>
                        <td className="p-3">
                          {ret.items?.map((it: any, i: number) => (
                            <div key={i}>
                              <p className="font-medium text-charcoal-900">{it.productName}</p>
                              <p className="text-[10px] text-charcoal-600">
                                Current: {it.size} → <strong className="text-sand-700">Swap to: {it.replacementSize || 'N/A'}</strong>
                              </p>
                            </div>
                          ))}
                        </td>
                        <td className="p-3 text-[11px] text-charcoal-600">{ret.items?.[0]?.reason || 'Fit issue'}</td>
                        <td className="p-3">
                          <Badge
                            variant={
                              ret.status === 'replacement_dispatched' || ret.status === 'refund_processed'
                                ? 'default'
                                : ret.status === 'approved'
                                ? 'sand'
                                : 'outline'
                            }
                          >
                            {ret.status}
                          </Badge>
                        </td>
                        <td className="p-3 font-mono text-[11px]">
                          {ret.pickupTrackingNumber || 'Pending'}
                        </td>
                        <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                          {returnActions(ret).map((action) => (
                            <Button
                              key={action.status}
                              variant={action.variant}
                              size="sm"
                              onClick={() => handleReturnTransition(ret._id, action.status)}
                            >
                              {action.label}
                            </Button>
                          ))}
                          {ret.status === 'refund_processed' && (
                            <span className="text-[11px] text-emerald-700 font-semibold flex items-center justify-end gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Refund processed
                            </span>
                          )}
                          {ret.status === 'rejected' && (
                            <span className="text-[11px] text-charcoal-500 font-semibold">Rejected</span>
                          )}
                          {ret.status === 'replacement_dispatched' && (
                            <span className="text-[11px] text-emerald-700 font-semibold flex items-center justify-end gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Dispatched
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 5: Variant Inventory Matrix */}
        {activeTab === 'inventory' && (
          <div className="bg-white p-6 sm:p-8 rounded-[24px] border border-[#E5E8E3]/80 shadow-[0_4px_24px_rgba(0,0,0,0.03)] space-y-6">
            <div>
              <h3 className="text-lg font-semibold text-[#181A18]">
                Shoe Size & Color Variant Inventory Control
              </h3>
              <p className="text-xs text-charcoal-500 mt-1">
                Real-time stock reservation and size-level allocation synced with Agra artisans.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-ivory-300 text-charcoal-500 uppercase tracking-wider text-[10px]">
                    <th className="p-3">Variant SKU</th>
                    <th className="p-3">Silhouette</th>
                    <th className="p-3">UK Size</th>
                    <th className="p-3">Color</th>
                    <th className="p-3">Available Pairs</th>
                    <th className="p-3">Reserved (In Checkout)</th>
                    <th className="p-3">Supplier Origin</th>
                    <th className="p-3 text-right">Stock Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ivory-200 text-charcoal-800">
                  {(inventoryList.length > 0 ? inventoryList : [
                    { variantSku: 'FTZ-BLG-TAN-UK8', product: { name: 'Agra Belgravia Loafer' }, size: 'UK 8', color: 'Vintage Tan', availableStock: 14, reservedStock: 1, supplierRef: 'SUP-AGR-01' },
                    { variantSku: 'FTZ-BLG-TAN-UK9', product: { name: 'Agra Belgravia Loafer' }, size: 'UK 9', color: 'Vintage Tan', availableStock: 11, reservedStock: 0, supplierRef: 'SUP-AGR-01' },
                    { variantSku: 'FTZ-TDM-COG-UK8', product: { name: 'Taj Double Monk' }, size: 'UK 8', color: 'Cognac Amber', availableStock: 8, reservedStock: 0, supplierRef: 'SUP-AGR-01' },
                    { variantSku: 'FTZ-TDM-COG-UK9', product: { name: 'Taj Double Monk' }, size: 'UK 9', color: 'Cognac Amber', availableStock: 6, reservedStock: 1, supplierRef: 'SUP-AGR-01' },
                  ]).map((inv) => (
                    <tr key={inv.variantSku} className="hover:bg-ivory-50/50">
                      <td className="p-3 font-mono font-medium">{inv.variantSku}</td>
                      <td className="p-3 font-medium text-charcoal-900">{inv.product?.name || 'Footzi Classic'}</td>
                      <td className="p-3 font-semibold">{inv.size}</td>
                      <td className="p-3">{inv.color}</td>
                      <td className="p-3">
                        {editingSku === inv.variantSku ? (
                          <input
                            type="number"
                            min={0}
                            value={editingStockVal}
                            onChange={(e) => setEditingStockVal(Number(e.target.value))}
                            className="w-20 px-2.5 py-1 border border-[#3B664A] rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#98C19F]/40"
                          />
                        ) : (
                          <span className={`font-semibold ${inv.availableStock <= 5 ? 'text-amber-700' : 'text-charcoal-900'}`}>
                            {inv.availableStock} pairs
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-charcoal-500">{inv.reservedStock || 0}</td>
                      <td className="p-3 font-mono text-sand-700">{inv.supplierRef || 'SUP-AGR-01'}</td>
                      <td className="p-3 text-right">
                        {editingSku === inv.variantSku ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => handleSaveStock(inv.variantSku)}
                            >
                              Save
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setEditingSku(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setEditingSku(inv.variantSku);
                              setEditingStockVal(inv.availableStock);
                            }}
                          >
                            Adjust Stock
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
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
            void fetchAdminData(); // new sizes and colours also show up in the inventory screen
          }}
        />
      )}
    </div>
  );
};
