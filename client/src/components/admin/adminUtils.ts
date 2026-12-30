export type AdminTab =
  | 'overview'
  | 'orders'
  | 'returns'
  | 'inventory'
  | 'purchase_orders'
  | 'locations'
  | 'suppliers'
  | 'suppliers_dropship'
  | 'products'
  | 'mobile_view'
  | 'customers'
  | 'sales'
  | 'coupons'
  | 'audit'
  | 'team'
  | 'settings';

export const BUSINESS_TIMEZONE = 'Asia/Kolkata';

export const formatISTDateTime = (value?: string | Date | null): string => {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    timeZone: BUSINESS_TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const formatISTDate = (value?: string | Date | null): string => {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    timeZone: BUSINESS_TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

export const makeIdempotencyKey = (prefix: string): string => {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
};

export const CARD_CLASS =
  'bg-white p-4 sm:p-8 rounded-[24px] border border-[#E5E8E3]/80 shadow-[0_4px_24px_rgba(0,0,0,0.03)] min-w-0 max-w-full';

export const INPUT_CLASS =
  'w-full bg-white border border-[#DFE3DC] px-3 py-2 rounded-xl text-xs text-[#181A18] focus:outline-none focus:border-[#3B664A] disabled:opacity-60';

export const statusBadgeVariant = (status: string): 'default' | 'sand' | 'outline' | 'subtle' => {
  switch (status) {
    case 'received':
    case 'delivered':
    case 'refund_processed':
    case 'replacement_dispatched':
      return 'subtle';
    case 'submitted':
    case 'approved':
    case 'dispatched':
    case 'partially_received':
    case 'processing':
    case 'shipped':
      return 'sand';
    case 'cancelled':
    case 'rejected':
    case 'failed':
      return 'default';
    default:
      return 'outline';
  }
};
