import { useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { config } from '../config.js';
import { useAction } from '../hooks.js';
import { useSession } from '../state/session.jsx';

const navStyle = ({ isActive }) =>
  `py-2 text-sm font-medium hover:text-brand-deep ${isActive ? 'text-brand-deep underline decoration-2 underline-offset-8' : ''}`;

/** After moving to another page, start at the top and move focus to its content. */
function usePageFocus(mainRef) {
  const { pathname } = useLocation();
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [pathname, mainRef]);
}

export function Shell() {
  const { user, loading, signOut } = useSession();
  const mainRef = useRef(null);
  usePageFocus(mainRef);

  const signingOut = useAction(signOut);

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-white focus:p-3"
      >
        Skip to content
      </a>
      {config.preview && (
        <aside
          aria-label="Preview notice"
          className="bg-ink px-4 py-1.5 text-center text-sm text-white"
        >
          Preview: agencies, trips and prices are samples. Reservations are not real.
        </aside>
      )}
      <header className="border-b border-line bg-white">
        <div className="wrap flex flex-wrap items-center justify-between gap-x-6 py-3">
          <Link to="/" className="py-2">
            <img
              src="/logo.png"
              alt={config.productName}
              width="930"
              height="153"
              className="h-6 w-auto sm:h-8"
            />
          </Link>
          <nav aria-label="Main" className="print:hidden flex flex-wrap items-center gap-x-5 sm:gap-x-7">
            <NavLink to="/help" className={navStyle}>Help</NavLink>
            {user && <NavLink to="/bookings" className={navStyle}>My bookings</NavLink>}
            {user && (
              <button
                type="button"
                className={navStyle({ isActive: false })}
                disabled={signingOut.busy}
                onClick={() => signingOut.run()}
              >
                Sign out
              </button>
            )}
            {!user && !loading && <NavLink to="/sign-in" className={navStyle}>Sign in</NavLink>}
          </nav>
        </div>
        {signingOut.error && (
          <p role="alert" className="wrap pb-3 font-semibold">
            You are still signed in. Check your connection, then sign out again.
          </p>
        )}
      </header>
      <main id="main" ref={mainRef} tabIndex={-1} className="flex-1">
        <Outlet />
      </main>
      <footer className="print:hidden bg-ink text-white [&_:focus-visible]:outline-accent">
        <div className="wrap flex flex-wrap items-center justify-between gap-6 py-10">
          <div>
            <img
              src="/logo-white.png"
              alt={config.productName}
              width="930"
              height="154"
              className="mb-3 h-8 w-auto"
            />
            <p className="text-sm text-white/80">Reserve a seat online, then pay at the agency.</p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
            <Link to="/help" className="text-sm font-medium underline-offset-4 hover:underline">Help</Link>
            <Link to="/privacy" className="text-sm font-medium underline-offset-4 hover:underline">Privacy</Link>
            <Link to="/terms" className="text-sm font-medium underline-offset-4 hover:underline">Terms</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
