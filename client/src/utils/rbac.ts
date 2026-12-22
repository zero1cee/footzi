export type StaffRole =
  | 'admin'
  | 'demo_admin'
  | 'inventory_operator'
  | 'procurement_manager'
  | 'fulfillment_operator'
  | 'reports_viewer';

export type UserRole = 'customer' | StaffRole;

export type Permission =
  | 'analytics:read'
  | 'orders:read'
  | 'orders:manage'
  | 'orders:refund'
  | 'orders:delete'
  | 'fulfillment:read'
  | 'fulfillment:write'
  | 'inventory:read'
  | 'inventory:write'
  | 'locations:read'
  | 'locations:write'
  | 'transfers:read'
  | 'transfers:write'
  | 'suppliers:read'
  | 'suppliers:write'
  | 'purchase_orders:read'
  | 'purchase_orders:write'
  | 'catalog:read'
  | 'catalog:write'
  | 'coupons:read'
  | 'coupons:write'
  | 'customers:read'
  | 'customers:export'
  | 'reports:read'
  | 'audit:read'
  | 'settings:read'
  | 'settings:write'
  | 'team:read'
  | 'team:write';

const ALL_PERMISSIONS: Permission[] = [
  'analytics:read',
  'orders:read',
  'orders:manage',
  'orders:refund',
  'orders:delete',
  'fulfillment:read',
  'fulfillment:write',
  'inventory:read',
  'inventory:write',
  'locations:read',
  'locations:write',
  'transfers:read',
  'transfers:write',
  'suppliers:read',
  'suppliers:write',
  'purchase_orders:read',
  'purchase_orders:write',
  'catalog:read',
  'catalog:write',
  'coupons:read',
  'coupons:write',
  'customers:read',
  'customers:export',
  'reports:read',
  'audit:read',
  'settings:read',
  'settings:write',
  'team:read',
  'team:write',
];

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  customer: [],
  admin: ALL_PERMISSIONS,
  demo_admin: [
    'analytics:read',
    'orders:read',
    'fulfillment:read',
    'inventory:read',
    'locations:read',
    'transfers:read',
    'suppliers:read',
    'purchase_orders:read',
    'catalog:read',
    'coupons:read',
    'customers:read',
    'reports:read',
    'audit:read',
    'settings:read',
  ],
  inventory_operator: [
    'analytics:read',
    'inventory:read',
    'inventory:write',
    'locations:read',
    'transfers:read',
    'transfers:write',
    'catalog:read',
    'audit:read',
  ],
  procurement_manager: [
    'analytics:read',
    'inventory:read',
    'locations:read',
    'suppliers:read',
    'suppliers:write',
    'purchase_orders:read',
    'purchase_orders:write',
    'transfers:read',
    'catalog:read',
    'audit:read',
  ],
  fulfillment_operator: [
    'analytics:read',
    'orders:read',
    'orders:manage',
    'fulfillment:read',
    'fulfillment:write',
    'inventory:read',
    'locations:read',
    'audit:read',
  ],
  reports_viewer: [
    'analytics:read',
    'reports:read',
    'orders:read',
    'inventory:read',
    'locations:read',
    'transfers:read',
    'suppliers:read',
    'purchase_orders:read',
    'catalog:read',
    'coupons:read',
    'audit:read',
  ],
};

export const ADMIN_PANEL_ROLES = new Set<string>([
  'admin',
  'demo_admin',
  'inventory_operator',
  'procurement_manager',
  'fulfillment_operator',
  'reports_viewer',
]);

export const ASSIGNABLE_STAFF_ROLES = [
  'admin',
  'inventory_operator',
  'procurement_manager',
  'fulfillment_operator',
  'reports_viewer',
] as const;

export const ROLE_METADATA: Record<
  StaffRole,
  { label: string; summary: string; permissions: readonly Permission[] }
> = {
  admin: {
    label: 'Owner / Super Admin',
    summary: 'Full access across operations, catalog, pricing, settings, customer exports, and team access.',
    permissions: ROLE_PERMISSIONS.admin,
  },
  inventory_operator: {
    label: 'Inventory & Transfer Operator',
    summary: 'Manage location SKU adjustments, view movement ledgers, and create/dispatch/receive stock transfers.',
    permissions: ROLE_PERMISSIONS.inventory_operator,
  },
  procurement_manager: {
    label: 'Procurement Manager',
    summary: 'Manage supplier directory, draft/submit factory purchase orders, and post PO goods receipts.',
    permissions: ROLE_PERMISSIONS.procurement_manager,
  },
  fulfillment_operator: {
    label: 'Order & Dropship Operator',
    summary: 'View orders, advance dropship workshop jobs, process size exchanges/returns, and handle pre-dispatch cancellations.',
    permissions: ROLE_PERMISSIONS.fulfillment_operator,
  },
  reports_viewer: {
    label: 'Reports & Finance Viewer',
    summary: 'Read-only visibility into analytics, sales reports, stock levels, POs, transfers, and audit logs without PII exports.',
    permissions: ROLE_PERMISSIONS.reports_viewer,
  },
  demo_admin: {
    label: 'Demo Admin (Read-Only)',
    summary: 'Public preview role with all write actions blocked and customer/supplier contacts masked.',
    permissions: ROLE_PERMISSIONS.demo_admin,
  },
};

export const isAdminRole = (role?: string): boolean => Boolean(role && ADMIN_PANEL_ROLES.has(role));

export const hasPermission = (role: string | undefined, permission: Permission): boolean => {
  if (!role || !(role in ROLE_PERMISSIONS)) return false;
  return ROLE_PERMISSIONS[role as UserRole].includes(permission);
};

export const getRoleLabel = (role?: string): string => {
  if (!role) return 'Guest';
  if (role in ROLE_METADATA) return ROLE_METADATA[role as StaffRole].label;
  if (role === 'customer') return 'Footzi Privé Patron';
  return role.replace(/_/g, ' ');
};
