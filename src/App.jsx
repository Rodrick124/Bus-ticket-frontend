import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import {
  AdminLayout, AgentLayout, OperatorLayout, PassengerLayout,
} from './components/DashboardLayout.tsx';
import {
  GuestRoute, MyDashboard, OperatorArea, PermissionGuard, ProtectedRoute, RoleGuard,
} from './components/guards.tsx';
import { Shell } from './components/Shell.jsx';
import { Loading } from './components/ui.jsx';
import { DASHBOARD_PATHS, PERMISSIONS } from './constants/permissions.ts';
import { AdminBooking } from './pages/admin/BookingActions.jsx';
import { AdminBookings } from './pages/admin/Bookings.jsx';
import { AdminFees } from './pages/admin/Fees.jsx';
import { AdminOperators } from './pages/admin/Operators.tsx';
import { AdminOverview } from './pages/admin/Overview.jsx';
import { AdminUsers } from './pages/admin/Users.tsx';
import { Departures } from './pages/agency/Departures.jsx';
import { Fleet } from './pages/agency/Fleet.jsx';
import { NewBooking } from './pages/agency/NewBooking.jsx';
import { Overview } from './pages/agency/Overview.jsx';
import { Reservation } from './pages/agency/Reservation.jsx';
import { Reservations } from './pages/agency/Reservations.jsx';
import { Schedules } from './pages/agency/Schedules.jsx';
import { Trip } from './pages/agency/Trip.jsx';
import { ForgotPassword, Register, ResetPassword, SignIn, VerifyEmail } from './pages/Auth.jsx';
import { Booking } from './pages/Booking.jsx';
import { Checkout } from './pages/Checkout.jsx';
import {
  About, Contact, OperatorPage, Operators, RoutesPage,
} from './pages/Discover.tsx';
import { Home } from './pages/Home.jsx';
import { Help, Legal, NotFound } from './pages/Info.jsx';
import { Bookings } from './pages/passenger/Bookings.tsx';
import { Notifications } from './pages/passenger/Notifications.tsx';
import { Overview as PassengerOverview } from './pages/passenger/Overview.tsx';
import { Payments, Receipt } from './pages/passenger/Payments.tsx';
import { Tickets } from './pages/passenger/Tickets.tsx';
import { MyTrips } from './pages/passenger/Trips.tsx';
import { Seats } from './pages/Seats.jsx';
import { TripDetails } from './pages/TripDetails.tsx';
import { Trips } from './pages/Trips.jsx';

// The charts library is large, so its pages load only when opened.
const AdminAnalytics = lazy(() => import('./pages/admin/Analytics.jsx')
  .then((module) => ({ default: module.AdminAnalytics })));
const Analytics = lazy(() => import('./pages/agency/Analytics.jsx')
  .then((module) => ({ default: module.Analytics })));
// Online payment is a step few visits reach.
const Pay = lazy(() => import('./pages/Pay.tsx').then((module) => ({ default: module.Pay })));
// So are the form libraries, until most forms use them.
const Profile = lazy(() => import('./pages/Profile.tsx')
  .then((module) => ({ default: module.Profile })));
const Settings = lazy(() => import('./pages/passenger/Settings.tsx')
  .then((module) => ({ default: module.Settings })));
const ApplyOperator = lazy(() => import('./pages/ApplyOperator.tsx')
  .then((module) => ({ default: module.ApplyOperator })));
// Pages that only operator staff open.
const Company = lazy(() => import('./pages/operator/Company.tsx')
  .then((module) => ({ default: module.Company })));
const Stations = lazy(() => import('./pages/operator/Stations.tsx')
  .then((module) => ({ default: module.Stations })));
const Staff = lazy(() => import('./pages/operator/Staff.tsx')
  .then((module) => ({ default: module.Staff })));
const Agents = lazy(() => import('./pages/operator/Agents.tsx')
  .then((module) => ({ default: module.Agents })));
// Pages that only ticket agents and staff checking tickets open.
const AgentOverview = lazy(() => import('./pages/agent/Overview.tsx')
  .then((module) => ({ default: module.AgentOverview })));
const CheckTicket = lazy(() => import('./pages/agent/CheckTicket.tsx')
  .then((module) => ({ default: module.CheckTicket })));
const Sales = lazy(() => import('./pages/agent/Sales.tsx')
  .then((module) => ({ default: module.Sales })));
// Admin pages opened less often.
const OperatorReview = lazy(() => import('./pages/admin/OperatorReview.tsx')
  .then((module) => ({ default: module.OperatorReview })));
const UserDetail = lazy(() => import('./pages/admin/UserDetail.tsx')
  .then((module) => ({ default: module.UserDetail })));
const AuditLog = lazy(() => import('./pages/admin/AuditLog.tsx')
  .then((module) => ({ default: module.AuditLog })));
const AdminSettings = lazy(() => import('./pages/admin/Settings.tsx')
  .then((module) => ({ default: module.AdminSettings })));
const SuperAdmins = lazy(() => import('./pages/superadmin/Admins.tsx')
  .then((module) => ({ default: module.SuperAdmins })));
const SuperRoles = lazy(() => import('./pages/superadmin/Roles.tsx')
  .then((module) => ({ default: module.SuperRoles })));

function Later({ children }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}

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
          <Route path="passenger/profile" element={<Later><Profile /></Later>} />
          <Route path="passenger/settings" element={<Later><Settings /></Later>} />
          <Route path="passenger/help" element={<Help inDashboard />} />
          <Route element={<PermissionGuard permission={PERMISSIONS.OPERATORS_APPLY} />}>
            <Route path="apply-operator" element={<Later><ApplyOperator /></Later>} />
          </Route>
        </Route>
        <Route element={<RoleGuard roles={ADMINS} />}>
          <Route path="admin" element={<AdminLayout />}>
            <Route index element={<MyDashboard />} />
            <Route path="dashboard" element={<AdminOverview />} />
            {/* The operators page was called agencies before. */}
            <Route path="agencies" element={<Navigate to="/admin/operators" replace />} />
            <Route path="operators" element={<AdminOperators />} />
            <Route path="operators/:operatorId" element={<Later><OperatorReview /></Later>} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="users/:userId" element={<Later><UserDetail /></Later>} />
            <Route element={<PermissionGuard permission={PERMISSIONS.AUDIT_READ} />}>
              <Route path="audit" element={<Later><AuditLog /></Later>} />
            </Route>
            <Route path="settings" element={<Later><AdminSettings /></Later>} />
            <Route path="bookings" element={<AdminBookings />} />
            <Route path="fees" element={<AdminFees />} />
            <Route path="analytics" element={<Later><AdminAnalytics /></Later>} />
            <Route path="bookings/:reference" element={<AdminBooking />} />
            <Route path="account" element={<Later><Profile withPassword /></Later>} />
          </Route>
        </Route>
        {/* The super admin's own pages. The admin pages above are theirs too. */}
        <Route element={<RoleGuard roles={['super_admin']} />}>
          <Route path="super-admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<AdminOverview superAdmin />} />
            <Route path="admins" element={<Later><SuperAdmins /></Later>} />
            <Route path="roles" element={<Later><SuperRoles /></Later>} />
          </Route>
        </Route>
        <Route element={<RoleGuard roles={STAFF} />}>
          <Route path="agency/*" element={<FromAgency />} />
          <Route element={<OperatorArea />}>
            <Route path="operator" element={<OperatorLayout />}>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<Overview />} />
              <Route path="reservations" element={<Reservations />} />
              <Route path="reservations/:reference" element={<Reservation />} />
              <Route path="trips" element={<Departures />} />
              <Route path="trips/:tripId" element={<Trip />} />
              <Route path="new-booking" element={<NewBooking />} />
              <Route element={<PermissionGuard permission={PERMISSIONS.TICKETS_VERIFY} />}>
                <Route path="check" element={<Later><CheckTicket /></Later>} />
              </Route>
              <Route element={<PermissionGuard permission={PERMISSIONS.SCHEDULES_MANAGE} />}>
                <Route path="schedules" element={<Schedules />} />
              </Route>
              <Route element={<PermissionGuard permission={PERMISSIONS.BUSES_MANAGE} />}>
                <Route path="fleet" element={<Fleet />} />
              </Route>
              <Route element={<PermissionGuard permission={PERMISSIONS.ANALYTICS_READ} />}>
                <Route path="analytics" element={<Later><Analytics /></Later>} />
              </Route>
              <Route element={<PermissionGuard permission={PERMISSIONS.STATIONS_MANAGE} />}>
                <Route path="stations" element={<Later><Stations /></Later>} />
              </Route>
              <Route element={<PermissionGuard permission={PERMISSIONS.AGENTS_READ} />}>
                <Route path="agents" element={<Later><Agents /></Later>} />
              </Route>
              <Route element={<PermissionGuard permission={PERMISSIONS.OPERATOR_PROFILE_MANAGE} />}>
                <Route path="company" element={<Later><Company /></Later>} />
                <Route path="staff" element={<Later><Staff /></Later>} />
              </Route>
              <Route path="account" element={<Later><Profile withPassword /></Later>} />
            </Route>
          </Route>
        </Route>
        <Route element={<RoleGuard roles={['agent']} />}>
          <Route path="agent" element={<AgentLayout />}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<Later><AgentOverview /></Later>} />
            <Route path="check" element={<Later><CheckTicket /></Later>} />
            <Route path="new-booking" element={<NewBooking />} />
            <Route path="trips" element={<Departures />} />
            <Route path="trips/:tripId" element={<Trip />} />
            <Route path="reservations" element={<Reservations />} />
            <Route path="reservations/:reference" element={<Reservation />} />
            <Route path="sales" element={<Later><Sales /></Later>} />
            <Route path="account" element={<Later><Profile withPassword /></Later>} />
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
          <Route path="bookings/:reference/pay" element={<Later><Pay /></Later>} />
        </Route>
        <Route path="help" element={<Help />} />
        <Route path="privacy" element={<Legal titleKey="common.privacy" />} />
        <Route path="terms" element={<Legal titleKey="common.terms" />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
