// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { expect, test } from 'vitest';
import {
  Can, GuestRoute, MyDashboard, OperatorArea, PermissionGuard, ProtectedRoute, RoleGuard,
} from '../src/components/guards.tsx';
import {
  can, homeFor, PERMISSIONS, ROLE_PERMISSIONS, ROLES,
} from '../src/constants/permissions.ts';
import { passwordError } from '../src/domain/validation.ts';
import { LanguageProvider } from '../src/state/language.tsx';
import { makeStore } from '../src/store/index.ts';
import { userChanged } from '../src/store/slices/authSlice.ts';
import type { Role, User } from '../src/types/domain.ts';

const person = (role: Role): User => ({
  name: 'Ada', email: `${role}@example.com`, phone: '', verified: true, role, agencyId: null,
});

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

/**
 * Opens `path` as `user` (null: signed out) and returns where the person ends up. The page stays
 * on screen until the next visit.
 */
let current: { unmount: () => void } | null = null;
function visit(path: string, user: User | null) {
  current?.unmount();
  const store = makeStore();
  store.dispatch(userChanged(user));
  current = render(
    <Provider store={store}>
      <LanguageProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route element={<GuestRoute />}>
              <Route path="sign-in" element={<p>sign-in page</p>} />
            </Route>
            <Route element={<ProtectedRoute />}>
              <Route path="dashboard" element={<MyDashboard />} />
              <Route element={<RoleGuard roles={['admin', 'super_admin']} />}>
                <Route path="admin" element={<p>admin page</p>} />
              </Route>
              <Route element={<RoleGuard roles={['super_admin']} />}>
                <Route path="super-admin/admins" element={<p>admins page</p>} />
              </Route>
              <Route element={<PermissionGuard permission={PERMISSIONS.BUSES_MANAGE} />}>
                <Route path="operator/fleet" element={<p>fleet page</p>} />
              </Route>
              <Route element={<PermissionGuard permission={PERMISSIONS.AGENTS_READ} />}>
                <Route path="operator/agents" element={<p>agents page</p>} />
              </Route>
              <Route element={<OperatorArea />}>
                <Route path="operator/reservations/*" element={<p>reservations page</p>} />
                <Route path="operator/company" element={<p>company page</p>} />
              </Route>
              <Route
                path="*"
                element={<Can permission={PERMISSIONS.TRIPS_MANAGE}><p>trip tools</p></Can>}
              />
            </Route>
          </Routes>
          <Where />
        </MemoryRouter>
      </LanguageProvider>
    </Provider>,
  );
  return screen.getByTestId('where').textContent;
}

test('signed-out people are sent to sign in, and come back afterwards', () => {
  expect(visit('/admin?tab=1', null)).toBe('/sign-in?next=%2Fadmin%3Ftab%3D1');
});

test('each role lands on its own dashboard', () => {
  expect(visit('/dashboard', person('passenger'))).toBe('/passenger/dashboard');
  expect(visit('/dashboard', person('agent'))).toBe('/agent/dashboard');
  expect(visit('/dashboard', person('operator'))).toBe('/operator/dashboard');
  expect(visit('/dashboard', person('admin'))).toBe('/admin/dashboard');
  expect(visit('/dashboard', person('super_admin'))).toBe('/super-admin/dashboard');
});

test('a role without access goes to its own dashboard', () => {
  expect(visit('/admin', person('operator'))).toBe('/operator/dashboard');
  expect(visit('/admin', person('super_admin'))).toBe('/admin');
  expect(screen.getByText('admin page')).toBeInTheDocument();
  expect(visit('/super-admin/admins', person('admin'))).toBe('/admin/dashboard');
  expect(visit('/super-admin/admins', person('super_admin'))).toBe('/super-admin/admins');
});

test('permissions decide pages and tools', () => {
  expect(visit('/operator/fleet', person('agent'))).toBe('/agent/dashboard');
  expect(visit('/operator/fleet', person('operator'))).toBe('/operator/fleet');
  expect(visit('/operator/agents', person('agent'))).toBe('/agent/dashboard');
  expect(visit('/operator/agents', person('operator'))).toBe('/operator/agents');
  visit('/operator/trips/1', person('agent'));
  expect(screen.queryByText('trip tools')).toBeNull();
});

test('agents use the operator pages they share in their own dashboard', () => {
  expect(visit('/operator/reservations/TH-1?x=1', person('agent'))).toBe('/agent/reservations/TH-1?x=1');
  expect(visit('/operator/company', person('agent'))).toBe('/agent/dashboard');
  expect(visit('/operator/reservations/TH-1', person('operator'))).toBe('/operator/reservations/TH-1');
});

test('signed-in people skip the sign-in page', () => {
  expect(visit('/sign-in?next=/bookings/TH-1', person('passenger'))).toBe('/bookings/TH-1');
  expect(visit('/sign-in', person('admin'))).toBe('/admin/dashboard');
  expect(visit('/sign-in?next=https://evil.example', person('operator'))).toBe('/operator/dashboard');
});

test('the permission table matches the backend', () => {
  expect(ROLES.every((role) => ROLE_PERMISSIONS[role].includes(PERMISSIONS.PROFILE_MANAGE_OWN))).toBe(true);
  expect(can(person('passenger'), PERMISSIONS.OPERATORS_APPLY)).toBe(true);
  expect(can(person('admin'), PERMISSIONS.OPERATORS_APPLY)).toBe(false);
  expect(can(person('admin'), PERMISSIONS.ADMINS_MANAGE)).toBe(false);
  expect(can(person('admin'), PERMISSIONS.SETTINGS_MANAGE)).toBe(false);
  expect(can(person('super_admin'), PERMISSIONS.ADMINS_MANAGE)).toBe(true);
  expect(can(person('agent'), PERMISSIONS.TRIPS_MANAGE)).toBe(false);
  // Agents sell and check tickets for their company, but do not run it.
  expect(can(person('agent'), PERMISSIONS.TICKETS_VERIFY)).toBe(true);
  expect(can(person('agent'), PERMISSIONS.STATIONS_MANAGE)).toBe(false);
  expect(can(person('agent'), PERMISSIONS.ANALYTICS_READ)).toBe(false);
  expect(can(person('operator'), PERMISSIONS.ANALYTICS_PLATFORM)).toBe(false);
  expect(can(person('admin'), PERMISSIONS.ANALYTICS_PLATFORM)).toBe(true);
  expect(can(null, PERMISSIONS.PROFILE_MANAGE_OWN)).toBe(false);
  expect(homeFor(undefined)).toBe('/passenger/dashboard');
});

test('passwords follow the backend rule', () => {
  expect(passwordError('abc12345')).toBe('');
  expect(passwordError('abc1234')).toBe('passwordRules');
  expect(passwordError('abcdefgh')).toBe('passwordRules');
  expect(passwordError('12345678')).toBe('passwordRules');
  // 72 bytes is the limit, and é takes two.
  expect(passwordError(`a1${'x'.repeat(70)}`)).toBe('');
  expect(passwordError(`a1${'é'.repeat(36)}`)).toBe('passwordRules');
});
