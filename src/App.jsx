import { Fragment, lazy, Suspense } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { AgencyLayout } from './components/AgencyLayout.jsx';
import { Shell } from './components/Shell.jsx';
import { LoadError, Loading } from './components/ui.jsx';
import { config } from './config.ts';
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
import { Home } from './pages/Home.jsx';
import { Help, Legal, NotFound } from './pages/Info.jsx';
import { Seats } from './pages/Seats.jsx';
import { Trips } from './pages/Trips.jsx';
import { useI18n } from './state/language.tsx';
import { useSession } from './state/session.tsx';

// The charts library is large, so its pages load only when opened.
const AdminAnalytics = lazy(() => import('./pages/admin/Analytics.jsx')
  .then((module) => ({ default: module.AdminAnalytics })));
const Analytics = lazy(() => import('./pages/agency/Analytics.jsx')
  .then((module) => ({ default: module.Analytics })));

function Later({ children }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}

function RequireUser() {
  const { t } = useI18n();
  const { user, loading, error, retry } = useSession();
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
  // If a different traveler signs in, start again so nobody sees another person's bookings.
  return <Fragment key={user.email}><Outlet /></Fragment>;
}

/** Used inside RequireUser. The API checks the role again for every request. */
function RequireRole({ role }) {
  const { user } = useSession();
  return user.role === role ? <Outlet /> : <Navigate to="/bookings" replace />;
}

export function App() {
  return (
    <Routes>
      <Route element={<RequireUser />}>
        <Route element={<RequireRole role="admin" />}>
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
        <Route element={<RequireRole role="agency" />}>
          <Route path="agency" element={<AgencyLayout />}>
            <Route index element={<Overview />} />
            <Route path="reservations" element={<Reservations />} />
            <Route path="reservations/:reference" element={<Reservation />} />
            <Route path="trips" element={<Departures />} />
            <Route path="trips/:tripId" element={<Trip />} />
            <Route path="new-booking" element={<NewBooking />} />
            <Route path="schedules" element={<Schedules />} />
            <Route path="fleet" element={<Fleet />} />
            <Route path="analytics" element={<Later><Analytics /></Later>} />
            <Route path="account" element={<Profile />} />
          </Route>
        </Route>
      </Route>
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="trips" element={<Trips />} />
        <Route path="trips/:tripId/seats" element={<Seats />} />
        <Route path="trips/:tripId/checkout" element={<Checkout />} />
        <Route path="sign-in" element={<SignIn />} />
        <Route path="register" element={<Register />} />
        {!config.live && (
          <>
            <Route path="verify-email" element={<VerifyEmail />} />
            <Route path="forgot-password" element={<ForgotPassword />} />
            <Route path="reset-password" element={<ResetPassword />} />
          </>
        )}
        <Route element={<RequireUser />}>
          <Route path="bookings/:reference" element={<Booking />} />
          <Route element={<AccountLayout />}>
            <Route path="bookings" element={<Bookings />} />
            <Route path="payments" element={<Payments />} />
            <Route path="profile" element={<Profile />} />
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
