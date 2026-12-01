import type { AdminRole } from '../../types/linkearn.ts';

export type AdminPermission =
  | 'overview:read'
  | 'users:read'
  | 'users:write'
  | 'wallets:read'
  | 'wallets:write'
  | 'transactions:read'
  | 'withdrawals:read'
  | 'withdrawals:write'
  | 'payments:read'
  | 'upi_accounts:read'
  | 'upi_accounts:write'
  | 'bank_accounts:read'
  | 'bank_accounts:write'
  | 'revenue:read'
  | 'links:read'
  | 'links:write'
  | 'uploads:read'
  | 'uploads:write'
  | 'finance:read'
  | 'finance:write'
  | 'ads:read'
  | 'ads:write'
  | 'integrations:read'
  | 'integrations:write'
  | 'storage:write'
  | 'email:write'
  | 'website:write'
  | 'support:read'
  | 'support:write'
  | 'security:read'
  | 'security:write'
  | 'redirect:read'
  | 'redirect:write'
  | 'staff:manage'
  | 'audit:read';

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  finance_manager: 'Finance Manager',
  ad_manager: 'Advertisement Manager',
  support_manager: 'Support Manager',
  viewer: 'Viewer (Read-Only)',
};

const ALL_PERMISSIONS: AdminPermission[] = [
  'overview:read',
  'users:read',
  'users:write',
  'wallets:read',
  'wallets:write',
  'transactions:read',
  'withdrawals:read',
  'withdrawals:write',
  'payments:read',
  'upi_accounts:read',
  'upi_accounts:write',
  'bank_accounts:read',
  'bank_accounts:write',
  'revenue:read',
  'links:read',
  'links:write',
  'uploads:read',
  'uploads:write',
  'finance:read',
  'finance:write',
  'ads:read',
  'ads:write',
  'integrations:read',
  'integrations:write',
  'storage:write',
  'email:write',
  'website:write',
  'support:read',
  'support:write',
  'security:read',
  'security:write',
  'redirect:read',
  'redirect:write',
  'staff:manage',
  'audit:read',
];

export const ROLE_PERMISSIONS: Record<AdminRole, ReadonlySet<AdminPermission>> = {
  super_admin: new Set<AdminPermission>(ALL_PERMISSIONS),
  admin: new Set<AdminPermission>(ALL_PERMISSIONS.filter((p) => p !== 'staff:manage')),
  finance_manager: new Set<AdminPermission>([
    'overview:read',
    'users:read',
    'wallets:read',
    'wallets:write',
    'transactions:read',
    'withdrawals:read',
    'withdrawals:write',
    'payments:read',
    'upi_accounts:read',
    'upi_accounts:write',
    'bank_accounts:read',
    'bank_accounts:write',
    'revenue:read',
    'finance:read',
    'finance:write',
    'audit:read',
  ]),
  ad_manager: new Set<AdminPermission>([
    'overview:read',
    'ads:read',
    'ads:write',
    'integrations:read',
    'integrations:write',
    'links:read',
    'uploads:read',
    'revenue:read',
    'redirect:read',
    'redirect:write',
  ]),
  support_manager: new Set<AdminPermission>([
    'overview:read',
    'users:read',
    'links:read',
    'links:write',
    'uploads:read',
    'uploads:write',
    'support:read',
    'support:write',
    'security:read',
    'redirect:read',
  ]),
  viewer: new Set<AdminPermission>([
    'overview:read',
    'users:read',
    'wallets:read',
    'transactions:read',
    'withdrawals:read',
    'payments:read',
    'upi_accounts:read',
    'bank_accounts:read',
    'revenue:read',
    'links:read',
    'uploads:read',
    'finance:read',
    'ads:read',
    'integrations:read',
    'support:read',
    'security:read',
    'redirect:read',
    'audit:read',
  ]),
};

export function hasAdminPermission(role: AdminRole | undefined, permission: AdminPermission): boolean {
  if (!role) return false;
  const set = ROLE_PERMISSIONS[role];
  return Boolean(set && set.has(permission));
}

export function isSectionPermitted(role: AdminRole | undefined, sectionId: string): boolean {
  if (!role) return false;
  if (role === 'super_admin') return true;
  const map: Record<string, AdminPermission> = {
    overview: 'overview:read',
    users: 'users:read',
    wallets: 'wallets:read',
    urls: 'links:read',
    uploads: 'uploads:read',
    downloads: 'uploads:read',
    redirect_management: 'redirect:read',
    earnings: 'transactions:read',
    withdrawals: 'withdrawals:read',
    upi_accounts: 'upi_accounts:read',
    bank_accounts: 'bank_accounts:read',
    payments: 'payments:read',
    transactions: 'transactions:read',
    revenue: 'revenue:read',
    earnings_settings: 'finance:write',
    referrals: 'users:read',
    ads: 'ads:read',
    adsense: 'ads:read',
    integrations: 'integrations:read',
    storage: 'storage:write',
    email: 'email:write',
    payment: 'finance:write',
    webhooks: 'integrations:read',
    website: 'website:write',
    seo: 'website:write',
    notifications: 'support:write',
    contact_messages: 'support:read',
    support: 'support:read',
    security: 'security:read',
    reports: 'overview:read',
    health: 'overview:read',
    account: 'overview:read',
    audit: 'audit:read',
  };
  const needed = map[sectionId] || 'overview:read';
  return hasAdminPermission(role, needed);
}
