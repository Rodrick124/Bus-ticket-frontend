import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { Shell } from './components/Shell.jsx';
import { Loading } from './components/ui.jsx';
import { AccountLayout, Bookings, Payments, Profile } from './pages/Account.jsx';
import { ForgotPassword, Register, ResetPassword, SignIn, VerifyEmail } from './pages/Auth.jsx';
import { Booking } from './pages/Booking.jsx';
import { Checkout } from './pages/Checkout.jsx';
import { Home } from './pages/Home.jsx';
import { Help, Legal, NotFound } from './pages/Info.jsx';
import { Seats } from './pages/Seats.jsx';
import { Trips } from './pages/Trips.jsx';
import { useSession } from './state/session.jsx';

function RequireUser() {
  const { user, loading } = useSession();
  const { pathname, search } = useLocation();
  if (loading) return <div className="wrap"><Loading /></div>;
  if (!user) {
    return <Navigate to={`/sign-in?next=${encodeURIComponent(pathname + search)}`} replace />;
  }
  return <Outlet />;
}

export function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="trips" element={<Trips />} />
        <Route path="trips/:tripId/seats" element={<Seats />} />
        <Route path="trips/:tripId/checkout" element={<Checkout />} />
        <Route path="sign-in" element={<SignIn />} />
        <Route path="register" element={<Register />} />
        <Route path="verify-email" element={<VerifyEmail />} />
        <Route path="forgot-password" element={<ForgotPassword />} />
        <Route path="reset-password" element={<ResetPassword />} />
        <Route element={<RequireUser />}>
          <Route path="bookings/:reference" element={<Booking />} />
          <Route element={<AccountLayout />}>
            <Route path="bookings" element={<Bookings />} />
            <Route path="payments" element={<Payments />} />
            <Route path="profile" element={<Profile />} />
          </Route>
        </Route>
        <Route path="help" element={<Help />} />
        <Route path="privacy" element={<Legal title="Privacy" />} />
        <Route path="terms" element={<Legal title="Terms" />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
