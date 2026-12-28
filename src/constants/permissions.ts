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
  /** Choose and hold seats for a while. */
  SEATS_RESERVE: 'seats:reserve',
  /** Who holds which seat on the operator's trips. */
  SEATS_MONITOR: 'seats:monitor',
  BOOKINGS_CREATE: 'bookings:create',
  /** The operator's bookings: find, change, cancel, record cash payments. */
  BOOKINGS_MANAGE: 'bookings:manage',
  PAYMENTS_MAKE: 'payments:make',
  PAYMENTS_READ: 'payments:read',
  REFUNDS_MANAGE: 'refunds:manage',
  /** The merchant accounts the company is paid into. */
  PAYMENT_ACCOUNTS_MANAGE: 'payment_accounts:manage',
  /** Accept, start and suspend any company's merchant accounts. */
  PAYMENT_ACCOUNTS_REVIEW: 'payment_accounts:review',
  /** What the company owes the platform, and saying that it was paid. */
  COMMISSIONS_READ: 'commissions:read',
  /** Set rates, confirm payments of commission and correct balances. */
  COMMISSIONS_MANAGE: 'commissions:manage',
  TICKETS_MANAGE: 'tickets:manage',
  /** Check tickets and mark passengers as boarded. */
  TICKETS_VERIFY: 'tickets:verify',
  AGENTS_READ: 'agents:read',
  AGENTS_MANAGE: 'agents:manage',
  AUDIT_READ: 'audit:read',
  /** The platform's booking and security rules. Super admins only. */
  SETTINGS_MANAGE: 'settings:manage',
  /** The operator's own reports. */
  ANALYTICS_READ: 'analytics:read',
  /** Reports across every operator. */
  ANALYTICS_PLATFORM: 'analytics:platform',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLES: readonly Role[] = ['passenger', 'operator', 'agent', 'admin', 'super_admin'];

const ALL = Object.values(PERMISSIONS);
const ADMIN = ALL.filter((permission) =>
  permission !== PERMISSIONS.ADMINS_MANAGE && permission !== PERMISSIONS.SETTINGS_MANAGE
  && permission !== PERMISSIONS.OPERATORS_APPLY);

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  passenger: [
    PERMISSIONS.PROFILE_MANAGE_OWN,
    PERMISSIONS.OPERATORS_APPLY,
    PERMISSIONS.SEATS_RESERVE,
    PERMISSIONS.BOOKINGS_CREATE,
    PERMISSIONS.PAYMENTS_MAKE,
  ],
  agent: [
    PERMISSIONS.PROFILE_MANAGE_OWN,
    PERMISSIONS.SEATS_RESERVE,
    PERMISSIONS.SEATS_MONITOR,
    PERMISSIONS.BOOKINGS_CREATE,
    PERMISSIONS.BOOKINGS_MANAGE,
    PERMISSIONS.PAYMENTS_MAKE,
    PERMISSIONS.PAYMENTS_READ,
    PERMISSIONS.TICKETS_MANAGE,
    PERMISSIONS.TICKETS_VERIFY,
  ],
  operator: [
    PERMISSIONS.PROFILE_MANAGE_OWN,
    PERMISSIONS.OPERATOR_PROFILE_MANAGE,
    PERMISSIONS.STATIONS_MANAGE,
    PERMISSIONS.BUSES_MANAGE,
    PERMISSIONS.ROUTES_MANAGE,
    PERMISSIONS.SCHEDULES_MANAGE,
    PERMISSIONS.TRIPS_MANAGE,
    PERMISSIONS.SEATS_RESERVE,
    PERMISSIONS.SEATS_MONITOR,
    PERMISSIONS.BOOKINGS_CREATE,
    PERMISSIONS.BOOKINGS_MANAGE,
    PERMISSIONS.PAYMENTS_MAKE,
    PERMISSIONS.PAYMENTS_READ,
    PERMISSIONS.REFUNDS_MANAGE,
    PERMISSIONS.PAYMENT_ACCOUNTS_MANAGE,
    PERMISSIONS.COMMISSIONS_READ,
    PERMISSIONS.TICKETS_MANAGE,
    PERMISSIONS.TICKETS_VERIFY,
    PERMISSIONS.AGENTS_READ,
    PERMISSIONS.AGENTS_MANAGE,
    PERMISSIONS.ANALYTICS_READ,
  ],
  admin: ADMIN,
  super_admin: [...ADMIN, PERMISSIONS.ADMINS_MANAGE, PERMISSIONS.SETTINGS_MANAGE],
};

export const isAdminRole = (role?: Role | null) => role === 'admin' || role === 'super_admin';

/** Operator staff and ticket agents, who work for one operator. */
export const isStaffRole = (role?: Role | null) => role === 'operator' || role === 'agent';

export const can = (user: { role: Role } | null | undefined, permission: Permission) =>
  Boolean(user && ROLE_PERMISSIONS[user.role]?.includes(permission));

/** Where each role lands after signing in. */
const HOME: Record<Role, string> = {
  passenger: '/passenger/dashboard',
  operator: '/operator/dashboard',
  agent: '/agent/dashboard',
  admin: '/admin/dashboard',
  super_admin: '/super-admin/dashboard',
};

export const homeFor = (role?: Role | null) => (role && HOME[role]) || HOME.passenger;

/** The addresses the brief gives each role's dashboard. */
export const DASHBOARD_PATHS: Record<Role, string> = {
  passenger: '/passenger/dashboard',
  operator: '/operator/dashboard',
  agent: '/agent/dashboard',
  admin: '/admin/dashboard',
  super_admin: '/super-admin/dashboard',
};
