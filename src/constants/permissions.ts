// A copy of the backend's src/constants/permissions.ts. The backend checks every request; the
// frontend uses this only to show people the pages and buttons their role can use. Keep the two
// in step when the backend changes.
import type { Role } from '../types/domain.ts';

export const PERMISSIONS = {
  PROFILE_MANAGE_OWN: 'profile:manage_own',
  USERS_READ: 'users:read',
  USERS_MANAGE: 'users:manage',
  /** Create, promote and demote administrators. */
  ADMINS_MANAGE: 'admins:manage',
  OPERATORS_APPLY: 'operators:apply',
  OPERATORS_READ_ALL: 'operators:read_all',
  /** Approve, reject, suspend and reactivate operators. */
  OPERATORS_MODERATE: 'operators:moderate',
  /** The operator's own profile, documents and staff. */
  OPERATOR_PROFILE_MANAGE: 'operator:profile_manage',
  STATIONS_MANAGE: 'stations:manage',
  BUSES_MANAGE: 'buses:manage',
  ROUTES_MANAGE: 'routes:manage',
  SCHEDULES_MANAGE: 'schedules:manage',
  TRIPS_MANAGE: 'trips:manage',
  AGENTS_READ: 'agents:read',
  AGENTS_MANAGE: 'agents:manage',
  AUDIT_READ: 'audit:read',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLES: readonly Role[] = ['passenger', 'operator', 'agent', 'admin', 'super_admin'];

const ALL = Object.values(PERMISSIONS);
const ADMIN = ALL.filter((permission) =>
  permission !== PERMISSIONS.ADMINS_MANAGE && permission !== PERMISSIONS.OPERATORS_APPLY);

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  passenger: [PERMISSIONS.PROFILE_MANAGE_OWN, PERMISSIONS.OPERATORS_APPLY],
  agent: [PERMISSIONS.PROFILE_MANAGE_OWN],
  operator: [
    PERMISSIONS.PROFILE_MANAGE_OWN,
    PERMISSIONS.OPERATOR_PROFILE_MANAGE,
    PERMISSIONS.STATIONS_MANAGE,
    PERMISSIONS.BUSES_MANAGE,
    PERMISSIONS.ROUTES_MANAGE,
    PERMISSIONS.SCHEDULES_MANAGE,
    PERMISSIONS.TRIPS_MANAGE,
    PERMISSIONS.AGENTS_READ,
    PERMISSIONS.AGENTS_MANAGE,
  ],
  admin: ADMIN,
  super_admin: [...ADMIN, PERMISSIONS.ADMINS_MANAGE],
};

export const isAdminRole = (role?: Role | null) => role === 'admin' || role === 'super_admin';

/** Operator staff and ticket agents, who work for one operator. */
export const isStaffRole = (role?: Role | null) => role === 'operator' || role === 'agent';

export const can = (user: { role: Role } | null | undefined, permission: Permission) =>
  Boolean(user && ROLE_PERMISSIONS[user.role]?.includes(permission));

/**
 * Where each role lands after signing in. INTEGRATION PLACEHOLDER: these become the brief's
 * /passenger/dashboard, /operator/dashboard and so on as workstreams 6 to 9 build those areas.
 * Until then, those addresses send people here.
 */
const HOME: Record<Role, string> = {
  passenger: '/bookings',
  operator: '/agency',
  agent: '/agency',
  admin: '/admin',
  super_admin: '/admin',
};

export const homeFor = (role?: Role | null) => (role && HOME[role]) || '/bookings';

/** The addresses the brief gives each role's dashboard. */
export const DASHBOARD_PATHS: Record<Role, string> = {
  passenger: '/passenger/dashboard',
  operator: '/operator/dashboard',
  agent: '/agent/dashboard',
  admin: '/admin/dashboard',
  super_admin: '/super-admin/dashboard',
};
