import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import { AgencyLayout } from './components/AgencyLayout.jsx';
import {
  GuestRoute, MyDashboard, PermissionGuard, ProtectedRoute, RoleGuard,
} from './components/guards.tsx';
import { Shell } from './components/Shell.jsx';
import { Loading } from './components/ui.jsx';
import { DASHBOARD_PATHS, PERMISSIONS } from './constants/permissions.ts';
import { AccountLayout, Bookings, Payments, Profile } from './pages/Account.jsx';
import { AdminAgencies } from './pages/admin/Agencies.jsx';
import { AdminBooking } from './pages/admin/BookingActions.jsx';
import { AdminBookings } from './pages/admin/Bookings.jsx';
import { AdminFees } from './pages/admin/Fees.jsx';
import { AdminOverview } from './pages/admin/Overview.jsx';
import { AdminUsers } from './pages/admin/Users.jsx';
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
const ApplyOperator = lazy(() => import('./pages/ApplyOperator.tsx')
  .then((module) => ({ default: module.ApplyOperator })));

function Later({ children }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}

const STAFF = ['operator', 'agent'];
const ADMINS = ['admin', 'super_admin'];

export function App() {
  return (
    <Routes>
      <Route element={<ProtectedRoute />}>
        {['dashboard', ...Object.values(DASHBOARD_PATHS).map((path) => path.slice(1))].map((path) => (
          <Route key={path} path={path} element={<MyDashboard />} />
        ))}
        <Route element={<RoleGuard roles={ADMINS} />}>
          <Route path="admin" element={<AgencyLayout admin />}>
            <Route index element={<AdminOverview />} />
            <Route path="agencies" element={<AdminAgencies />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="bookings" element={<AdminBookings />} />
            <Route path="fees" element={<AdminFees />} />
            <Route path="analytics" element={<Later><AdminAnalytics /></Later>} />
            <Route path="bookings/:reference" element={<AdminBooking />} />
            <Route path="account" element={<Profile />} />
          </Route>
        </Route>
        <Route element={<RoleGuard roles={STAFF} />}>
          <Route path="agency" element={<AgencyLayout />}>
            <Route index element={<Overview />} />
            <Route path="reservations" element={<Reservations />} />
            <Route path="reservations/:reference" element={<Reservation />} />
            <Route path="trips" element={<Departures />} />
            <Route path="trips/:tripId" element={<Trip />} />
            <Route path="new-booking" element={<NewBooking />} />
            <Route element={<PermissionGuard permission={PERMISSIONS.SCHEDULES_MANAGE} />}>
              <Route path="schedules" element={<Schedules />} />
            </Route>
            <Route element={<PermissionGuard permission={PERMISSIONS.BUSES_MANAGE} />}>
              <Route path="fleet" element={<Fleet />} />
            </Route>
            <Route element={<RoleGuard roles={['operator']} />}>
              <Route path="analytics" element={<Later><Analytics /></Later>} />
            </Route>
            <Route path="account" element={<Profile />} />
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
          <Route element={<AccountLayout />}>
            <Route path="bookings" element={<Bookings />} />
            <Route path="payments" element={<Payments />} />
            <Route path="profile" element={<Profile />} />
            <Route element={<PermissionGuard permission={PERMISSIONS.OPERATORS_APPLY} />}>
              <Route path="apply-operator" element={<Later><ApplyOperator /></Later>} />
            </Route>
          </Route>
        </Route>
        <Route path="help" element={<Help />} />
        <Route path="privacy" element={<Legal titleKey="common.privacy" />} />
        <Route path="terms" element={<Legal titleKey="common.terms" />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
