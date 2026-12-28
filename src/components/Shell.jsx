import { Languages, Menu, WifiOff, X } from 'lucide-react';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { config } from '../config.ts';
import { homeFor } from '../constants/permissions.ts';
import { useAction, useOnline } from '../hooks.js';
import { languages } from '../i18n/translate.js';
import { useI18n } from '../state/language.tsx';
import { useSession } from '../state/session.tsx';
import { ErrorBoundary } from './ErrorBoundary.jsx';
import { ReportProblem } from './ReportProblem.tsx';
import { Loading } from './ui.jsx';

const navStyle = ({ isActive }) =>
  `py-2 text-left text-sm font-medium hover:text-brand-deep ${isActive ? 'text-brand-deep underline decoration-2 underline-offset-8' : ''}`;

/** After moving to another page, start at the top and move focus to its content. */
export function usePageFocus(mainRef, pathname) {
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [pathname, mainRef]);
}

/** Switches to the other language. Its name is always written in that language. */
export function LanguageButton() {
  const { t, language, changeLanguage } = useI18n();
  const [changed, setChanged] = useState(false);
  const next = language === 'en' ? 'fr' : 'en';
  return (
    <>
      <button
        type="button"
        lang={next}
        className="flex min-h-11 items-center gap-1.5 px-2 text-sm font-medium hover:text-brand-deep print:hidden"
        onClick={async () => {
          if (await changeLanguage(next)) setChanged(true);
        }}
      >
        {/* The smallest phones only have room for the letters. */}
        <Languages size={18} className="max-[22.5rem]:hidden" aria-hidden="true" />
        <span className="sm:hidden" aria-hidden="true">{languages[next].short}</span>
        <span className="sr-only sm:not-sr-only">{languages[next].name}</span>
      </button>
      {/* Tell screen reader users that the whole page has changed. */}
      <span role="status" className="sr-only">{changed && t('common.languageChanged')}</span>
    </>
  );
}

/** Longer French labels don't fit beside the logo on a phone, so the links go in a menu. */
function Navigation({ onSignOut, isSigningOut }) {
  const { t } = useI18n();
  const { user, loading } = useSession();
  const [open, setOpen] = useState(false);
  const menuButton = useRef(null);

  function closeOnEscape(event) {
    if (event.key !== 'Escape' || !open) return;
    setOpen(false);
    menuButton.current.focus();
  }

  const close = () => setOpen(false);
  const MenuIcon = open ? X : Menu;
  return (
    <nav
      aria-label={t('common.mainNav')}
      className="contents print:hidden"
      onKeyDown={closeOnEscape}
    >
      <div className="ml-auto flex items-center">
        <LanguageButton />
        <button
          ref={menuButton}
          type="button"
          className="-mr-2 flex min-h-11 items-center gap-2 px-2 text-sm font-medium lg:hidden"
          aria-expanded={open}
          aria-controls="main-menu"
          onClick={() => setOpen(!open)}
        >
          <MenuIcon size={20} aria-hidden="true" />
          {t('common.menu')}
        </button>
      </div>
      <div
        id="main-menu"
        className={`${open ? 'flex' : 'hidden'} w-full flex-col border-t border-line pt-2 lg:flex lg:w-auto lg:flex-row lg:items-center lg:gap-6 lg:border-0 lg:pt-0`}
      >
        {publicLinks.map(([to, label]) => (
          <NavLink key={to} to={to} className={navStyle} onClick={close}>{t(label)}</NavLink>
        ))}
        <span aria-hidden="true" className="my-2 h-px bg-line lg:my-0 lg:h-6 lg:w-px" />
        {user && (
          <NavLink to={homeFor(user.role)} className={navStyle} onClick={close}>
            {t('common.dashboard')}
          </NavLink>
        )}
        {user && (
          <NavLink to="/passenger/bookings" className={navStyle} onClick={close}>
            {t('common.myBookings')}
          </NavLink>
        )}
        {user && (
          <button
            type="button"
            className={navStyle({ isActive: false })}
            disabled={isSigningOut}
            onClick={onSignOut}
          >
            {t('common.signOut')}
          </button>
        )}
        {!user && !loading && (
          <>
            <NavLink to="/sign-in" className={navStyle} onClick={close}>
              {t('common.signIn')}
            </NavLink>
            <Link
              to="/register"
              className="button button-accent mt-2 mb-3 min-h-10 py-2 text-sm lg:my-0"
              onClick={close}
            >
              {t('common.createAccount')}
            </Link>
          </>
        )}
      </div>
    </nav>
  );
}

const publicLinks = [
  ['/routes', 'common.routes'], ['/operators', 'common.operators'],
  ['/about', 'common.about'], ['/contact', 'common.contact'],
];

const footerLinks = [
  ...publicLinks,
  ['/help', 'common.help'], ['/privacy', 'common.privacy'], ['/terms', 'common.terms'],
];

export function Shell() {
  const { t } = useI18n();
  const { signOut } = useSession();
  const { pathname } = useLocation();
  const online = useOnline();
  const mainRef = useRef(null);
  usePageFocus(mainRef, pathname);

  const signingOut = useAction(signOut);

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-white focus:p-3"
      >
        {t('common.skip')}
      </a>
      {config.preview && (
        <aside
          aria-label={t('common.previewLabel')}
          className="bg-ink px-4 py-1.5 text-center text-sm text-white"
        >
          {t('common.previewNotice')}
        </aside>
      )}
      <header className="border-b border-line bg-white">
        <div className="wrap flex flex-wrap items-center justify-between gap-x-2 py-3 sm:gap-x-6">
          <Link to="/" className="py-2">
            {/* The kit asks for at least 120 px of width, which is 24 px of height. */}
            <img
              src="/brand/transpohub-horizontal-color.svg"
              alt={config.productName}
              width="1280"
              height="256"
              className="h-7 w-auto sm:h-9"
            />
          </Link>
          <Navigation
            isSigningOut={signingOut.busy}
            onSignOut={() => signingOut.run()}
          />
        </div>
        {signingOut.error && (
          <p role="alert" className="wrap pb-3 font-semibold">
            {t('common.signOutFailed')}
          </p>
        )}
        <div role="status" className="print:hidden">
          {!online && (
            <p className="flex items-center justify-center gap-2 border-t border-line bg-accent-pale px-4 py-2 text-sm font-medium">
              <WifiOff size={16} className="flex-none" aria-hidden="true" />
              {t('common.offline')}
            </p>
          )}
        </div>
      </header>
      <main id="main" ref={mainRef} tabIndex={-1} className="flex-1">
        <ErrorBoundary resetKey={pathname}>
          <Suspense fallback={<div className="wrap"><Loading /></div>}><Outlet /></Suspense>
        </ErrorBoundary>
      </main>
      <footer className="bg-ink text-white print:hidden [&_:focus-visible]:outline-sunrise">
        <div className="wrap flex flex-wrap items-center justify-between gap-6 py-10">
          <div>
            <img
              src="/brand/transpohub-horizontal-on-dark.svg"
              alt={config.productName}
              width="1280"
              height="256"
              className="mb-3 h-9 w-auto"
            />
            <p className="text-sm text-white/80">{t(config.payOnline ? 'common.tagline' : 'common.taglineCash')}</p>
          </div>
          <nav aria-label={t('common.footerNav')} className="flex flex-wrap gap-x-6 gap-y-2">
            {footerLinks.map(([to, label]) => (
              <Link
                key={to}
                to={to}
                className="py-1 text-sm font-medium underline-offset-4 hover:underline"
              >
                {t(label)}
              </Link>
            ))}
            <ReportProblem className="py-1 text-sm font-medium underline-offset-4 hover:underline" />
          </nav>
        </div>
      </footer>
    </div>
  );
}
