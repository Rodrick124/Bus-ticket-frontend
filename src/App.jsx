import { Navigate, Route, Routes, useLocation } from 'react-router';
import {
  AdminLayout, AgentLayout, OperatorLayout, PassengerLayout,
} from './components/DashboardLayout.tsx';
import {
  GuestRoute, MyDashboard, OperatorArea, PermissionGuard, ProtectedRoute, RoleGuard,
} from './components/guards.tsx';
import { lazyPage } from './components/lazyPage.ts';
import { Shell } from './components/Shell.jsx';
import { LIVE } from './config.ts';
import { DASHBOARD_PATHS, PERMISSIONS } from './constants/permissions.ts';
import { ForgotPassword, Register, ResetPassword, SignIn, VerifyEmail } from './pages/Auth.jsx';
import {
  About, Contact, OperatorPage, Operators, RoutesPage,
} from './pages/Discover.tsx';
import { Home } from './pages/Home.jsx';
import { Help, NotFound } from './pages/Info.jsx';
import { Seats } from './pages/Seats.jsx';
import { TripDetails } from './pages/TripDetails.tsx';
import { Trips } from './pages/Trips.jsx';

// The public pages and the way from search to checkout are in the main file, so each step opens at
// once on a slow phone.
// Every other page loads when it is first opened.
const Legal = lazyPage(() => import('./pages/Legal.tsx'), 'Legal');
const Checkout = lazyPage(() => import('./pages/Checkout.jsx'), 'Checkout');
const Booking = lazyPage(() => import('./pages/Booking.jsx'), 'Booking');
const Pay = lazyPage(() => import('./pages/Pay.tsx'), 'Pay');
const PaymentReturn = lazyPage(() => import('./pages/PaymentReturn.tsx'), 'PaymentReturn');
const Profile = lazyPage(() => import('./pages/Profile.tsx'), 'Profile');
const ApplyOperator = lazyPage(() => import('./pages/ApplyOperator.tsx'), 'ApplyOperator');

// Passenger dashboard
const PassengerOverview = lazyPage(() => import('./pages/passenger/Overview.tsx'), 'Overview');
const MyTrips = lazyPage(() => import('./pages/passenger/Trips.tsx'), 'MyTrips');
const Bookings = lazyPage(() => import('./pages/passenger/Bookings.tsx'), 'Bookings');
const Tickets = lazyPage(() => import('./pages/passenger/Tickets.tsx'), 'Tickets');
const Payments = lazyPage(() => import('./pages/passenger/Payments.tsx'), 'Payments');
const Receipt = lazyPage(() => import('./pages/passenger/Payments.tsx'), 'Receipt');
const Notifications = lazyPage(() => import('./pages/passenger/Notifications.tsx'), 'Notifications');
const Settings = lazyPage(() => import('./pages/passenger/Settings.tsx'), 'Settings');

// Operator dashboard. Agents use some of these pages too. The backend and the demo work differently
// here (drivers, moving passengers, routes), so each has its own pages. These choices name the setting
// itself instead of LIVE: only then does the build leave out the files of the other side.
const Overview = import.meta.env.VITE_API_BASE_URL
  ? lazyPage(() => import('./pages/live/Overview.tsx'), 'OperatorDashboard')
  : lazyPage(() => import('./pages/agency/Overview.jsx'), 'Overview');
const Reservations = import.meta.env.VITE_API_BASE_URL
  ? lazyPage(() => import('./pages/live/Reservations.tsx'), 'StaffReservations')
  : lazyPage(() => import('./pages/agency/Reservations.jsx'), 'Reservations');
const Reservation = import.meta.env.VITE_API_BASE_URL
  ? lazyPage(() => import('./pages/live/Reservation.tsx'), 'StaffReservation')
  : lazyPage(() => import('./pages/agency/Reservation.jsx'), 'Reservation');
const Departures = import.meta.env.VITE_API_BASE_URL
  ? lazyPage(() => import('./pages/live/Departures.tsx'), 'StaffDepartures')
  : lazyPage(() => import('./pages/agency/Departures.jsx'), 'Departures');
const Trip = import.meta.env.VITE_API_BASE_URL
  ? lazyPage(() => import('./pages/live/Trip.tsx'), 'StaffTripPage')
  : lazyPage(() => import('./pages/agency/Trip.jsx'), 'Trip');
const NewBooking = import.meta.env.VITE_API_BASE_URL
  ? lazyPage(() => import('./pages/live/CounterBooking.tsx'), 'CounterBooking')
  : lazyPage(() => import('./pages/agency/NewBooking.jsx'), 'NewBooking');
const Schedules = import.meta.env.VITE_API_BASE_URL
  ? lazyPage(() => import('./pages/live/Schedules.tsx'), 'OperatorSchedules')
  : lazyPage(() => import('./pages/agency/Schedules.jsx'), 'Schedules');
const Fleet = import.meta.env.VITE_API_BASE_URL
  ? lazyPage(() => import('./pages/live/Buses.tsx'), 'Buses')
  : lazyPage(() => import('./pages/agency/Fleet.jsx'), 'Fleet');
const Analytics = import.meta.env.VITE_API_BASE_URL
  ? lazyPage(() => import('./pages/live/Analytics.tsx'), 'OperatorAnalytics')
  : lazyPage(() => import('./pages/agency/Analytics.jsx'), 'Analytics');
const OperatorRoutes = lazyPage(() => import('./pages/live/Routes.tsx'), 'OperatorRoutes');
const PaymentAccounts = lazyPage(() => import('./pages/live/PaymentAccounts.tsx'), 'PaymentAccounts');
const Commission = lazyPage(() => import('./pages/live/Commission.tsx'), 'OperatorCommission');
const Company = lazyPage(() => import('./pages/operator/Company.tsx'), 'Company');
const Stations = lazyPage(() => import('./pages/operator/Stations.tsx'), 'Stations');
const Staff = lazyPage(() => import('./pages/operator/Staff.tsx'), 'Staff');
const RefundLink = lazyPage(() => import('./pages/live/RefundLink.tsx'), 'RefundLink');
const Agents = lazyPage(() => import('./pages/operator/Agents.tsx'), 'Agents');

// Agent dashboard
const AgentOverview = lazyPage(() => import('./pages/agent/Overview.tsx'), 'AgentOverview');
const CheckTicket = lazyPage(() => import('./pages/agent/CheckTicket.tsx'), 'CheckTicket');
const Sales = lazyPage(() => import('./pages/agent/Sales.tsx'), 'Sales');

// Admin and super admin dashboards
const AdminOverview = lazyPage(() => import('./pages/admin/Overview.jsx'), 'AdminOverview');
const AdminOperators = lazyPage(() => import('./pages/admin/Operators.tsx'), 'AdminOperators');
const OperatorReview = lazyPage(() => import('./pages/admin/OperatorReview.tsx'), 'OperatorReview');
const AdminUsers = lazyPage(() => import('./pages/admin/Users.tsx'), 'AdminUsers');
const UserDetail = lazyPage(() => import('./pages/admin/UserDetail.tsx'), 'UserDetail');
const AuditLog = lazyPage(() => import('./pages/admin/AuditLog.tsx'), 'AuditLog');
const PlatformSettings = import.meta.env.VITE_API_BASE_URL
  ? lazyPage(() => import('./pages/superadmin/Settings.tsx'), 'PlatformRulesPage')
  : lazyPage(() => import('./pages/admin/Settings.tsx'), 'AdminSettings');
// With the backend, admins use the same booking, report and transport pages as staff, for every
// company.
const AdminBookings = import.meta.env.VITE_API_BASE_URL ? Reservations
  : lazyPage(() => import('./pages/admin/Bookings.jsx'), 'AdminBookings');
const AdminBooking = import.meta.env.VITE_API_BASE_URL ? Reservation
  : lazyPage(() => import('./pages/admin/BookingActions.jsx'), 'AdminBooking');
const PaymentsPage = lazyPage(() => import('./pages/admin/Payments.tsx'), 'PaymentsPage');
const AdminRefunds = lazyPage(() => import('./pages/admin/Refunds.tsx'), 'AdminRefunds');
// The backend has commission where the demo has service fees.
const AdminFees = import.meta.env.VITE_API_BASE_URL
  ? lazyPage(() => import('./pages/admin/Commission.tsx'), 'AdminCommission')
  : lazyPage(() => import('./pages/admin/Fees.jsx'), 'AdminFees');
const AdminPaymentAccounts = lazyPage(() => import('./pages/admin/PaymentAccounts.tsx'), 'AdminPaymentAccounts');
const AdminAnalytics = import.meta.env.VITE_API_BASE_URL ? Analytics
  : lazyPage(() => import('./pages/admin/Analytics.jsx'), 'AdminAnalytics');
const SuperAdmins = lazyPage(() => import('./pages/superadmin/Admins.tsx'), 'SuperAdmins');
const SuperRoles = lazyPage(() => import('./pages/superadmin/Roles.tsx'), 'SuperRoles');

// Addresses from before the passenger dashboard, which emails and bookmarks may still use.
const MOVED = {
  bookings: '/passenger/bookings', payments: '/passenger/payments', profile: '/passenger/profile',
  passenger: '/passenger/dashboard',
};

const STAFF = ['operator', 'agent'];
const OWN_DASHBOARDS = [
  'passenger/dashboard', 'operator/dashboard', 'agent/dashboard', 'admin/dashboard', 'super-admin/dashboard',
];

/** The operator dashboard was at /agency before. Keeps the rest of the address. */
function FromAgency() {
  const { pathname, search } = useLocation();
  const rest = pathname.replace(/^\/agency\/?/, '');
  return <Navigate to={`/operator/${rest || 'dashboard'}${search}`} replace />;
}
const ADMINS = ['admin', 'super_admin'];

export function App() {
  return (
    <Routes>
      <Route element={<ProtectedRoute />}>
        {['dashboard', ...Object.values(DASHBOARD_PATHS).map((path) => path.slice(1))]
          .filter((path) => !OWN_DASHBOARDS.includes(path))
          .map((path) => <Route key={path} path={path} element={<MyDashboard />} />)}
        {Object.entries(MOVED).map(([path, to]) => (
          <Route key={path} path={path} element={<Navigate to={to} replace />} />
        ))}
        {/* For every role: anyone with an account can book a trip. */}
        <Route element={<PassengerLayout />}>
          <Route path="passenger/dashboard" element={<PassengerOverview />} />
          <Route path="passenger/trips" element={<MyTrips />} />
          <Route path="passenger/bookings" element={<Bookings />} />
          <Route path="passenger/tickets" element={<Tickets />} />
          <Route path="passenger/payments" element={<Payments />} />
          <Route path="passenger/payments/:paymentId" element={<Receipt />} />
          <Route path="passenger/notifications" element={<Notifications />} />
          <Route path="passenger/profile" element={<Profile />} />
          <Route path="passenger/settings" element={<Settings />} />
          <Route path="passenger/help" element={<Help inDashboard />} />
          <Route element={<PermissionGuard permission={PERMISSIONS.OPERATORS_APPLY} />}>
            <Route path="apply-operator" element={<ApplyOperator />} />
          </Route>
        </Route>
        <Route element={<RoleGuard roles={ADMINS} />}>
          <Route path="admin" element={<AdminLayout />}>
            <Route index element={<MyDashboard />} />
            <Route path="dashboard" element={<AdminOverview />} />
            {LIVE && <Route path="notifications" element={<Notifications />} />}
            {/* The operators page was called agencies before. */}
            <Route path="agencies" element={<Navigate to="/admin/operators" replace />} />
            <Route path="operators" element={<AdminOperators />} />
            <Route path="operators/:operatorId" element={<OperatorReview />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="users/:userId" element={<UserDetail />} />
            <Route element={<PermissionGuard permission={PERMISSIONS.AUDIT_READ} />}>
              <Route path="audit" element={<AuditLog />} />
            </Route>
            <Route element={<PermissionGuard permission={PERMISSIONS.SETTINGS_MANAGE} />}>
              <Route path="settings" element={<PlatformSettings />} />
            </Route>
            <Route path="bookings" element={<AdminBookings />} />
            <Route path="fees" element={<AdminFees />} />
            {LIVE && <Route path="payments" element={<PaymentsPage />} />}
            {LIVE && <Route path="refunds" element={<AdminRefunds />} />}
            {LIVE && <Route path="payment-accounts" element={<AdminPaymentAccounts />} />}
            {/* The operators' pages, for the company the admin chooses. The demo has none of these. */}
            {LIVE && (
              <>
                <Route element={<PermissionGuard permission={PERMISSIONS.BUSES_MANAGE} />}>
                  <Route path="fleet" element={<Fleet />} />
                </Route>
                <Route element={<PermissionGuard permission={PERMISSIONS.ROUTES_MANAGE} />}>
                  <Route path="routes" element={<OperatorRoutes />} />
                </Route>
                <Route element={<PermissionGuard permission={PERMISSIONS.STATIONS_MANAGE} />}>
                  <Route path="stations" element={<Stations />} />
                </Route>
                <Route element={<PermissionGuard permission={PERMISSIONS.SCHEDULES_MANAGE} />}>
                  <Route path="schedules" element={<Schedules />} />
                </Route>
                <Route element={<PermissionGuard permission={PERMISSIONS.TRIPS_MANAGE} />}>
                  <Route path="trips" element={<Departures />} />
                  <Route path="trips/:tripId" element={<Trip />} />
                </Route>
                <Route element={<PermissionGuard permission={PERMISSIONS.AGENTS_READ} />}>
                  <Route path="agents" element={<Agents />} />
                </Route>
              </>
            )}
            <Route path="analytics" element={<AdminAnalytics />} />
            <Route path="bookings/:reference" element={<AdminBooking />} />
            <Route path="account" element={<Profile withPassword />} />
          </Route>
        </Route>
        {/* The super admin's own pages. The admin pages above are theirs too. */}
        <Route element={<RoleGuard roles={['super_admin']} />}>
          <Route path="super-admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<AdminOverview superAdmin />} />
            <Route path="admins" element={<SuperAdmins />} />
            <Route path="roles" element={<SuperRoles />} />
          </Route>
        </Route>
        <Route element={<RoleGuard roles={STAFF} />}>
          <Route path="agency/*" element={<FromAgency />} />
          <Route element={<OperatorArea />}>
            <Route path="operator" element={<OperatorLayout />}>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<Overview />} />
              {LIVE && <Route path="notifications" element={<Notifications />} />}
              {LIVE && <Route path="refunds/:refundId" element={<RefundLink />} />}
              <Route path="reservations" element={<Reservations />} />
              <Route path="reservations/:reference" element={<Reservation />} />
              <Route path="trips" element={<Departures />} />
              <Route path="trips/:tripId" element={<Trip />} />
              <Route path="new-booking" element={<NewBooking />} />
              <Route element={<PermissionGuard permission={PERMISSIONS.TICKETS_VERIFY} />}>
                <Route path="check" element={<CheckTicket />} />
              </Route>
              <Route element={<PermissionGuard permission={PERMISSIONS.SCHEDULES_MANAGE} />}>
                <Route path="schedules" element={<Schedules />} />
              </Route>
              {LIVE && (
                <Route element={<PermissionGuard permission={PERMISSIONS.ROUTES_MANAGE} />}>
                  <Route path="routes" element={<OperatorRoutes />} />
                </Route>
              )}
              <Route element={<PermissionGuard permission={PERMISSIONS.BUSES_MANAGE} />}>
                <Route path="fleet" element={<Fleet />} />
              </Route>
              <Route element={<PermissionGuard permission={PERMISSIONS.ANALYTICS_READ} />}>
                <Route path="analytics" element={<Analytics />} />
                {LIVE && <Route path="sales" element={<Sales />} />}
                {LIVE && <Route path="payments" element={<PaymentsPage />} />}
              </Route>
              {LIVE && (
                <>
                  <Route element={<PermissionGuard permission={PERMISSIONS.PAYMENT_ACCOUNTS_MANAGE} />}>
                    <Route path="payment-accounts" element={<PaymentAccounts />} />
                  </Route>
                  <Route element={<PermissionGuard permission={PERMISSIONS.COMMISSIONS_READ} />}>
                    <Route path="commission" element={<Commission />} />
                  </Route>
                </>
              )}
              <Route element={<PermissionGuard permission={PERMISSIONS.STATIONS_MANAGE} />}>
                <Route path="stations" element={<Stations />} />
              </Route>
              <Route element={<PermissionGuard permission={PERMISSIONS.AGENTS_READ} />}>
                <Route path="agents" element={<Agents />} />
              </Route>
              <Route element={<PermissionGuard permission={PERMISSIONS.OPERATOR_PROFILE_MANAGE} />}>
                <Route path="company" element={<Company />} />
                <Route path="staff" element={<Staff />} />
              </Route>
              <Route path="account" element={<Profile withPassword />} />
            </Route>
          </Route>
        </Route>
        <Route element={<RoleGuard roles={['agent']} />}>
          <Route path="agent" element={<AgentLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<AgentOverview />} />
            <Route path="check" element={<CheckTicket />} />
            <Route path="new-booking" element={<NewBooking />} />
            <Route path="trips" element={<Departures />} />
            <Route path="trips/:tripId" element={<Trip />} />
            <Route path="reservations" element={<Reservations />} />
            <Route path="reservations/:reference" element={<Reservation />} />
            <Route path="sales" element={<Sales />} />
            <Route path="account" element={<Profile withPassword />} />
          </Route>
        </Route>
      </Route>
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="trips" element={<Trips />} />
        <Route path="trips/:tripId" element={<TripDetails />} />
        <Route path="trips/:tripId/seats" element={<Seats />} />
        <Route path="routes" element={<RoutesPage />} />
        <Route path="operators" element={<Operators />} />
        <Route path="operators/:operatorId" element={<OperatorPage />} />
        <Route path="about" element={<About />} />
        <Route path="contact" element={<Contact />} />
        <Route path="trips/:tripId/checkout" element={<Checkout />} />
        <Route element={<GuestRoute />}>
          <Route path="sign-in" element={<SignIn />} />
          <Route path="register" element={<Register />} />
        </Route>
        <Route path="verify-email" element={<VerifyEmail />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route path="reset-password" element={<ResetPassword />} />
        {/* Staff accounts created by an admin or operator choose their first password here. */}
        <Route path="set-password" element={<ResetPassword invitation />} />
        <Route element={<ProtectedRoute />}>
          <Route path="bookings/:reference" element={<Booking />} />
          <Route path="bookings/:reference/pay" element={<Pay />} />
          <Route path="payments/return" element={<PaymentReturn />} />
        </Route>
        <Route path="help" element={<Help />} />
        <Route path="privacy" element={<Legal page="privacy" />} />
        <Route path="terms" element={<Legal page="terms" />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
