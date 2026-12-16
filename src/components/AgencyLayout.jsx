import {
  Building2, Bus, CalendarClock, CalendarDays, ChartColumn, CircleUserRound, LayoutDashboard, LogOut, Menu, PlusCircle, Ticket, Users, Wallet, X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { config } from '../config.ts';
import { can, PERMISSIONS } from '../constants/permissions.ts';
import { useAction, useOnline } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import { useSession } from '../state/session.tsx';
import { ErrorBoundary } from './ErrorBoundary.jsx';
import { LanguageButton, usePageFocus } from './Shell.jsx';

// The last item, when there is one, says who sees the link. The routes in App.jsx use the same rules.
const agencyLinks = [
  ['/agency', 'agency.dashboard', LayoutDashboard],
  ['/agency/reservations', 'agency.reservations', Ticket],
  ['/agency/trips', 'agency.departures', CalendarDays],
  ['/agency/new-booking', 'agency.newBooking', PlusCircle],
  ['/agency/schedules', 'agency.schedules', CalendarClock, (user) => can(user, PERMISSIONS.SCHEDULES_MANAGE)],
  ['/agency/fleet', 'agency.fleet', Bus, (user) => can(user, PERMISSIONS.BUSES_MANAGE)],
  ['/agency/analytics', 'analytics.title', ChartColumn, (user) => user.role === 'operator'],
  ['/agency/account', 'agency.account', CircleUserRound],
];

const adminLinks = [
  ['/admin', 'agency.dashboard', LayoutDashboard],
  ['/admin/agencies', 'admin.agencies', Building2],
  ['/admin/users', 'admin.users', Users],
  ['/admin/bookings', 'admin.bookings', Ticket],
  ['/admin/fees', 'fee.title', Wallet],
  ['/admin/analytics', 'analytics.title', ChartColumn],
  ['/admin/account', 'agency.account', CircleUserRound],
];

const itemStyle = 'flex min-h-11 items-center gap-3 rounded-xl px-3 text-left font-medium';

/** The frame of both dashboards: a sidebar on wide screens, and a menu on phones. */
export function AgencyLayout({ admin = false }) {
  const { t } = useI18n();
  const { user, signOut } = useSession();
  const { pathname } = useLocation();
  const online = useOnline();
  const mainRef = useRef(null);
  const [open, setOpen] = useState(false);
  const signingOut = useAction(signOut);
  usePageFocus(mainRef, pathname);
  const MenuIcon = open ? X : Menu;
  const links = (admin ? adminLinks : agencyLinks).filter(([, , , shows]) => !shows || shows(user));
  const home = links[0][0];
  const Avatar = admin ? Building2 : Bus;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[16rem_1fr] lg:grid-rows-[100%] print:block">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-white focus:p-3"
      >
        {t('common.skip')}
      </a>
      <header className="border-b border-line bg-white p-4 lg:border-r lg:border-b-0 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to={home} className="py-1">
            <img
              src="/brand/transpohub-horizontal-color.svg"
              alt={config.productName}
              width="1280"
              height="256"
              className="h-7 w-auto"
            />
          </Link>
          <button
            type="button"
            className="flex min-h-11 items-center gap-2 px-2 text-sm font-medium lg:hidden"
            aria-expanded={open}
            aria-controls="agency-menu"
            onClick={() => setOpen(!open)}
          >
            <MenuIcon size={20} aria-hidden="true" />
            {t('common.menu')}
          </button>
        </div>
        <div id="agency-menu" className={`${open ? 'block' : 'hidden'} lg:block`}>
          <div className="my-5 flex items-center gap-3 border-y border-line py-4 lg:flex-col lg:text-center">
            <span className="grid size-12 flex-none place-items-center rounded-full bg-brand-pale text-brand-deep lg:size-16">
              <Avatar size={28} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <p className="min-w-0 text-sm break-words text-ink-soft">
              {t('agency.welcome')}
              <span className="block text-base font-semibold text-ink">{user.name}</span>
            </p>
          </div>
          <nav aria-label={admin ? t('admin.nav') : t('agency.nav')} className="grid gap-1">
            {links.map(([to, label, Icon]) => (
              <NavLink
                key={to}
                to={to}
                end={to === home}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  `${itemStyle} ${isActive ? 'bg-brand-pale text-brand-deep' : 'hover:bg-canvas'}`}
              >
                <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                {t(label)}
              </NavLink>
            ))}
            <button
              type="button"
              className={`${itemStyle} hover:bg-canvas`}
              disabled={signingOut.busy}
              onClick={() => signingOut.run()}
            >
              <LogOut size={20} strokeWidth={1.75} aria-hidden="true" />
              {t('common.signOut')}
            </button>
          </nav>
          <div className="mt-4"><LanguageButton /></div>
          {signingOut.error && (
            <p role="alert" className="mt-2 font-semibold">{t('common.signOutFailed')}</p>
          )}
        </div>
      </header>
      <div className="min-w-0">
        {config.preview && (
          <aside
            aria-label={t('common.previewLabel')}
            className="bg-ink px-4 py-1.5 text-center text-sm text-white print:hidden"
          >
            {t('common.previewNotice')}
          </aside>
        )}
        <div role="status" className="print:hidden">
          {!online && (
            <p className="border-b border-line bg-accent-pale px-4 py-2 text-center text-sm font-medium">
              {t('common.offline')}
            </p>
          )}
        </div>
        <main id="main" ref={mainRef} tabIndex={-1} className="p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-[68rem]">
            <ErrorBoundary resetKey={pathname}>
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  );
}
