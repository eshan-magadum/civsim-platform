export const ROLES = [
  'USER',
  'ANALYST',
  'SUPPORT',
  'MODERATOR',
  'FINANCE',
  'SUPERADMIN',
] as const;

export type Role = (typeof ROLES)[number];

export const PERMISSIONS = {
  ADMIN_PORTAL_ACCESS: 'admin:portal:access',
  ANALYTICS_READ: 'analytics:read',
  EXPORT_CSV: 'export:csv',
  USERS_READ: 'users:read',
  USERS_SUSPEND: 'users:suspend',
  USERS_ROLE_ASSIGN: 'users:role_assign',
  AUDIT_READ: 'audit:read',
  FINANCE_READ: 'finance:read',
  FINANCE_FRAUD_RESOLVE: 'finance:fraud_resolve',
  ANNOUNCEMENTS_MANAGE: 'announcements:manage',
  FEATURE_FLAGS_MANAGE: 'feature_flags:manage',
  MAINTENANCE_MANAGE: 'maintenance:manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  USER: new Set<Permission>(),
  ANALYST: new Set<Permission>([
    PERMISSIONS.ADMIN_PORTAL_ACCESS,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.EXPORT_CSV,
    PERMISSIONS.USERS_READ,
    PERMISSIONS.FINANCE_READ,
    PERMISSIONS.AUDIT_READ,
  ]),
  SUPPORT: new Set<Permission>([
    PERMISSIONS.ADMIN_PORTAL_ACCESS,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.USERS_READ,
    PERMISSIONS.AUDIT_READ,
  ]),
  MODERATOR: new Set<Permission>([
    PERMISSIONS.ADMIN_PORTAL_ACCESS,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.USERS_READ,
    PERMISSIONS.USERS_SUSPEND,
    PERMISSIONS.AUDIT_READ,
    PERMISSIONS.ANNOUNCEMENTS_MANAGE,
  ]),
  FINANCE: new Set<Permission>([
    PERMISSIONS.ADMIN_PORTAL_ACCESS,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.EXPORT_CSV,
    PERMISSIONS.USERS_READ,
    PERMISSIONS.FINANCE_READ,
    PERMISSIONS.FINANCE_FRAUD_RESOLVE,
    PERMISSIONS.AUDIT_READ,
  ]),
  SUPERADMIN: new Set<Permission>(Object.values(PERMISSIONS)),
};

export function isValidRole(role: string): role is Role {
  return (ROLES as readonly string[]).includes(role);
}

export function isAdminRole(role: string): boolean {
  return isValidRole(role) && role !== 'USER';
}

export function hasPermission(role: string, permission: Permission): boolean {
  if (!isValidRole(role)) return false;
  return ROLE_PERMISSIONS[role].has(permission);
}

export function getPermissionsForRole(role: string): Permission[] {
  if (!isValidRole(role)) return [];
  return Array.from(ROLE_PERMISSIONS[role]);
}
