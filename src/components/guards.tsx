// Route guards. They only decide what people see: the backend checks every request again.
import { Fragment, type ReactNode } from 'react';
import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router';
import {
  can, homeFor, type Permission,
} from '../constants/permissions.ts';
import { safeNext } from '../domain/search.ts';
import { useI18n } from '../state/language.tsx';
import { useSession } from '../state/session.tsx';
import type { Role, User } from '../types/domain.ts';
import { LoadError, Loading } from './ui.jsx';

/** Pages for signed-in people. Others go to sign in, and come back here afterwards. */
export function ProtectedRoute() {
  const { t } = useI18n();
  const {
    user, loading, error, retry,
  } = useSession();
  const { pathname, search } = useLocation();
  if (loading) return <div className="wrap"><Loading /></div>;
  if (error) {
    return (
      <div className="wrap">
        <LoadError
          error={error}
          onRetry={retry}
          heading={t('common.yourAccount')}
          title={t('common.sessionCheckFailed')}
        />
      </div>
    );
  }
  if (!user) {
    return <Navigate to={`/sign-in?next=${encodeURIComponent(pathname + search)}`} replace />;
  }
  // If someone else signs in, start again so nobody sees another person's data.
  return <Fragment key={user.email}><Outlet /></Fragment>;
}

/** Where a signed-in person goes next: the `next` address, or their own dashboard. */
export function useNextPath() {
  const [params] = useSearchParams();
  const { user } = useSession();
  return safeNext(params.get('next'), homeFor(user?.role));
}

/** Sign-in and registration. Someone already signed in goes on to their page. */
export function GuestRoute() {
  const { user } = useSession();
  const next = useNextPath();
  return user ? <Navigate to={next} replace /> : <Outlet />;
}

/** Used inside ProtectedRoute. Other roles go to their own dashboard. */
export function RoleGuard({ roles }: { roles: readonly Role[] }) {
  const { user } = useSession() as { user: User };
  return roles.includes(user.role) ? <Outlet /> : <Navigate to={homeFor(user.role)} replace />;
}

/** Used inside ProtectedRoute. People whose role lacks the permission go to their dashboard. */
export function PermissionGuard({ permission }: { permission: Permission }) {
  const { user } = useSession() as { user: User };
  return can(user, permission) ? <Outlet /> : <Navigate to={homeFor(user.role)} replace />;
}

/** Shows its children only to people whose role has the permission. */
export function Can({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { user } = useSession();
  return can(user as User | null, permission) ? children : null;
}

/** Operator pages that ticket agents also use. They have them in their own dashboard. */
const AGENT_PAGES = /^(reservations|trips|new-booking|check|account)(\/|$)/;

/**
 * Used inside RoleGuard for staff. Agents work in /agent: an operator address leads to the same page
 * there, or to their dashboard.
 */
export function OperatorArea() {
  const { user } = useSession() as { user: User };
  const { pathname, search } = useLocation();
  if (user.role !== 'agent') return <Outlet />;
  const rest = pathname.replace(/^\/operator\/?/, '');
  return <Navigate to={AGENT_PAGES.test(rest) ? `/agent/${rest}${search}` : homeFor('agent')} replace />;
}

/** /dashboard and the brief's per-role addresses lead to the signed-in person's dashboard. */
export function MyDashboard() {
  const { user } = useSession() as { user: User };
  return <Navigate to={homeFor(user.role)} replace />;
}
