// The frame of every dashboard: a sidebar on wide screens that can shrink to icons, and a menu on
// phones. Each area below says which links it shows.
import {
  Armchair, Bell, Building2, Bus, CalendarClock, CalendarDays, ChartColumn, CircleHelp,
  CircleUserRound, CreditCard, IdCard, KeyRound, Landmark, LayoutDashboard, LogOut, MapPin, Menu, PanelLeftClose, PanelLeftOpen, Percent,
  PlusCircle, Route as RouteIcon, ScanLine, ScrollText, Search, Settings, ShieldCheck, Store, Ticket, TicketCheck, Undo2, Users, UsersRound, Wallet, X,
  type LucideIcon,
} from 'lucide-react';
import {
  Fragment, Suspense, useRef, useState,
} from 'react';
import {
  Link, NavLink, Outlet, useLocation, useOutletContext,
} from 'react-router';
import { api } from '../api/index.js';
import { config } from '../config.ts';
import { can, PERMISSIONS } from '../constants/permissions.ts';
import { useAction, useLoad, useOnline } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import { useSession } from '../state/session.tsx';
import type { NotificationPage, User } from '../types/domain.ts';
import { UserPhoto } from './common/UserPhoto.tsx';
import { ErrorBoundary } from './ErrorBoundary.jsx';
import { LanguageButton, usePageFocus } from './Shell.jsx';
import { ReportProblem } from './ReportProblem.tsx';
import { Loading } from './ui.jsx';

interface DashboardLink {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Long menus have headings. Links with the same one stand together. */
  section?: 'people' | 'transport' | 'money' | 'platform';
  /** Who sees the link. The routes in App.jsx use the same rules. */
  shows?: (user: User) => boolean;
  /** A number to draw attention to, such as unread notifications. */
  badge?: number;
}

const operatorLinks: DashboardLink[] = [
  { to: '/operator/dashboard', label: 'agency.dashboard', icon: LayoutDashboard },
  {
    // The demo has news for passengers only.
    to: '/operator/notifications', label: 'passenger.notifications', icon: Bell, shows: () => config.live,
  },
  { to: '/operator/reservations', label: 'agency.reservations', icon: Ticket },
  { to: '/operator/trips', label: 'agency.departures', icon: CalendarDays },
  { to: '/operator/new-booking', label: 'agency.newBooking', icon: PlusCircle },
  {
    to: '/operator/check',
    label: 'ticketCheck.title',
    icon: ScanLine,
    shows: (user) => can(user, PERMISSIONS.TICKETS_VERIFY),
  },
  {
    to: '/operator/schedules',
    label: 'agency.schedules',
    icon: CalendarClock,
    shows: (user) => can(user, PERMISSIONS.SCHEDULES_MANAGE),
  },
  {
    to: '/operator/routes',
    label: 'routeAdmin.title',
    icon: RouteIcon,
    // The demo has no pages for routes and company-wide sales.
    shows: (user) => config.live && can(user, PERMISSIONS.ROUTES_MANAGE),
  },
  {
    to: '/operator/fleet',
    label: config.live ? 'agency.buses' : 'agency.fleet',
    icon: Bus,
    shows: (user) => can(user, PERMISSIONS.BUSES_MANAGE),
  },
  {
    to: '/operator/stations',
    label: 'stations.title',
    icon: MapPin,
    shows: (user) => can(user, PERMISSIONS.STATIONS_MANAGE),
  },
  {
    to: '/operator/agents',
    label: 'agents.title',
    icon: IdCard,
    shows: (user) => can(user, PERMISSIONS.AGENTS_READ),
  },
  {
    to: '/operator/staff',
    label: 'staff.title',
    icon: UsersRound,
    shows: (user) => can(user, PERMISSIONS.OPERATOR_PROFILE_MANAGE),
  },
  {
    to: '/operator/company',
    label: 'company.title',
    icon: Building2,
    shows: (user) => can(user, PERMISSIONS.OPERATOR_PROFILE_MANAGE),
  },
  {
    to: '/operator/sales',
    label: 'sales.title',
    icon: Wallet,
    shows: (user) => config.live && can(user, PERMISSIONS.ANALYTICS_READ),
  },
  {
    to: '/operator/payments',
    label: 'account.payments',
    icon: CreditCard,
    shows: (user) => config.live && can(user, PERMISSIONS.ANALYTICS_READ),
  },
  {
    to: '/operator/payment-accounts',
    label: 'payAccount.title',
    icon: Landmark,
    // The demo has no payment accounts and commission.
    shows: (user) => config.live && can(user, PERMISSIONS.PAYMENT_ACCOUNTS_MANAGE),
  },
  {
    to: '/operator/commission',
    label: 'commission.title',
    icon: Percent,
    shows: (user) => config.live && can(user, PERMISSIONS.COMMISSIONS_READ),
  },
  {
    to: '/operator/analytics',
    label: 'analytics.title',
    icon: ChartColumn,
    shows: (user) => can(user, PERMISSIONS.ANALYTICS_READ),
  },
  { to: '/operator/account', label: 'agency.account', icon: CircleUserRound },
];

/** Ticket agents: selling at the counter and boarding passengers. */
const agentLinks: DashboardLink[] = [
  { to: '/agent/dashboard', label: 'agency.dashboard', icon: LayoutDashboard },
  { to: '/agent/check', label: 'ticketCheck.title', icon: ScanLine },
  { to: '/agent/new-booking', label: 'agency.newBooking', icon: PlusCircle },
  { to: '/agent/trips', label: 'agency.departures', icon: CalendarDays },
  { to: '/agent/reservations', label: 'agency.reservations', icon: Ticket },
  { to: '/agent/sales', label: 'sales.title', icon: Wallet },
  { to: '/agent/account', label: 'agency.account', icon: CircleUserRound },
];

const superAdmin = (user: User) => can(user, PERMISSIONS.ADMINS_MANAGE);

/** Admins and super admins share these pages. Super admins also manage the admins. */
const adminLinks: DashboardLink[] = [
  {
    to: '/admin/dashboard', label: 'agency.dashboard', icon: LayoutDashboard, shows: (user) => !superAdmin(user),
  },
  {
    to: '/super-admin/dashboard', label: 'agency.dashboard', icon: LayoutDashboard, shows: superAdmin,
  },
  {
    to: '/admin/notifications', label: 'passenger.notifications', icon: Bell, shows: () => config.live,
  },
  { to: '/admin/operators', label: 'operatorAdmin.title', icon: Building2, section: 'people' },
  { to: '/admin/users', label: 'admin.users', icon: Users, section: 'people' },
  { to: '/admin/bookings', label: 'admin.bookings', icon: Ticket, section: 'transport' },
  {
    to: '/admin/trips',
    label: 'agency.departures',
    icon: CalendarDays,
    section: 'transport',
    shows: (user) => config.live && can(user, PERMISSIONS.TRIPS_MANAGE),
  },
  {
    to: '/admin/schedules',
    label: 'agency.schedules',
    icon: CalendarClock,
    section: 'transport',
    shows: (user) => config.live && can(user, PERMISSIONS.SCHEDULES_MANAGE),
  },
  {
    to: '/admin/routes',
    label: 'adminTransport.routes',
    icon: RouteIcon,
    section: 'transport',
    shows: (user) => config.live && can(user, PERMISSIONS.ROUTES_MANAGE),
  },
  {
    to: '/admin/fleet',
    label: 'agency.buses',
    icon: Bus,
    section: 'transport',
    shows: (user) => config.live && can(user, PERMISSIONS.BUSES_MANAGE),
  },
  {
    to: '/admin/stations',
    label: 'stations.title',
    icon: MapPin,
    section: 'transport',
    shows: (user) => config.live && can(user, PERMISSIONS.STATIONS_MANAGE),
  },
  {
    to: '/admin/agents',
    label: 'agents.title',
    icon: IdCard,
    section: 'transport',
    shows: (user) => config.live && can(user, PERMISSIONS.AGENTS_READ),
  },
  {
    to: '/admin/payments', label: 'account.payments', icon: CreditCard, section: 'money', shows: () => config.live,
  },
  {
    to: '/admin/refunds', label: 'reservations.refunds', icon: Undo2, section: 'money', shows: () => config.live,
  },
  { to: '/admin/fees', label: config.live ? 'commission.title' : 'fee.title', icon: Wallet, section: 'money' },
  {
    to: '/admin/payment-accounts',
    label: 'payAccount.title',
    icon: Landmark,
    section: 'money',
    shows: (user) => config.live && can(user, PERMISSIONS.PAYMENT_ACCOUNTS_REVIEW),
  },
  { to: '/admin/analytics', label: 'analytics.title', icon: ChartColumn, section: 'money' },
  {
    to: '/admin/audit', label: 'audit.title', icon: ScrollText, section: 'platform', shows: (user) => can(user, PERMISSIONS.AUDIT_READ),
  },
  {
    to: '/admin/settings',
    label: 'platformSettings.title',
    icon: Settings,
    section: 'platform',
    shows: (user) => can(user, PERMISSIONS.SETTINGS_MANAGE),
  },
  {
    to: '/super-admin/admins', label: 'superAdmin.admins', icon: ShieldCheck, section: 'platform', shows: superAdmin,
  },
  {
    to: '/super-admin/roles', label: 'superAdmin.roles', icon: KeyRound, section: 'platform', shows: superAdmin,
  },
  { to: '/admin/account', label: 'agency.account', icon: CircleUserRound },
];

const passengerLinks: DashboardLink[] = [
  { to: '/passenger/dashboard', label: 'passenger.overview', icon: LayoutDashboard },
  { to: '/', label: 'passenger.search', icon: Search },
  { to: '/passenger/trips', label: 'passenger.trips', icon: Armchair },
  { to: '/passenger/bookings', label: 'common.myBookings', icon: Ticket },
  { to: '/passenger/tickets', label: 'passenger.tickets', icon: TicketCheck },
  { to: '/passenger/payments', label: 'account.payments', icon: Wallet },
  { to: '/passenger/notifications', label: 'passenger.notifications', icon: Bell },
  { to: '/passenger/profile', label: 'account.profile', icon: CircleUserRound },
  { to: '/passenger/settings', label: 'passenger.settings', icon: Settings },
  {
    to: '/apply-operator',
    label: 'account.operatorTab',
    icon: Store,
    shows: (user) => can(user, PERMISSIONS.OPERATORS_APPLY),
  },
  { to: '/passenger/help', label: 'passenger.help', icon: CircleHelp },
];

const itemStyle = 'relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-left font-medium';

const SIDEBAR_KEY = 'transpohub.sidebar';

/** Remembers whether the sidebar is small. Some browsers block storage; it then starts wide. */
function useSmallSidebar() {
  const [small, setSmall] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) === 'small';
    } catch {
      return false;
    }
  });
  function toggle() {
    const next = !small;
    setSmall(next);
    try {
      localStorage.setItem(SIDEBAR_KEY, next ? 'small' : 'wide');
    } catch {
      // The choice still applies until the page reloads.
    }
  }
  return [small, toggle] as const;
}

function DashboardLayout({
  links, navLabel, fallbackIcon, context,
}: {
  links: DashboardLink[];
  navLabel: string;
  /** Shown when the person has no picture. */
  fallbackIcon: LucideIcon;
  /** Data the pages inside can read with useOutletContext. */
  context?: unknown;
}) {
  const { t } = useI18n();
  const { user, signOut } = useSession() as ReturnType<typeof useSession> & { user: User };
  const { pathname, search } = useLocation();
  // The company an administrator chose stays chosen on the other transport pages.
  const company = new URLSearchParams(search).get('company');
  const online = useOnline();
  const mainRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [small, toggleSmall] = useSmallSidebar();
  const signingOut = useAction(() => signOut());
  usePageFocus(mainRef, pathname);
  const MenuIcon = open ? X : Menu;
  const SizeIcon = small ? PanelLeftOpen : PanelLeftClose;
  const shown = links.filter(({ shows }) => !shows || shows(user));
  const home = links[0]!.to;
  // In the small sidebar the words stay for screen readers, and show when pointed at.
  const wordStyle = small ? 'lg:sr-only' : '';
  const itemPlace = small ? 'lg:justify-center' : '';

  return (
    <div
      className={`min-h-screen lg:grid lg:grid-rows-[100%] print:block ${small ? 'lg:grid-cols-[5rem_1fr]' : 'lg:grid-cols-[16rem_1fr]'}`}
    >
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-white focus:p-3"
      >
        {t('common.skip')}
      </a>
      <header className={`border-b border-line bg-white p-4 lg:border-r lg:border-b-0 print:hidden ${small ? 'lg:px-3' : ''}`}>
        <div className={`flex flex-wrap items-center justify-between gap-2 ${itemPlace}`}>
          <Link to={home} className={`py-1 ${small ? 'lg:hidden' : ''}`}>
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
            aria-controls="dashboard-menu"
            onClick={() => setOpen(!open)}
          >
            <MenuIcon size={20} aria-hidden="true" />
            {t('common.menu')}
          </button>
          <button
            type="button"
            className="hidden size-11 place-items-center rounded-xl text-ink-soft hover:bg-canvas hover:text-ink lg:grid"
            aria-label={t(small ? 'common.widenMenu' : 'common.shrinkMenu')}
            title={t(small ? 'common.widenMenu' : 'common.shrinkMenu')}
            onClick={toggleSmall}
          >
            <SizeIcon size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div id="dashboard-menu" className={`${open ? 'block' : 'hidden'} lg:block`}>
          <div className="my-5 flex items-center gap-3 border-y border-line py-4 lg:flex-col lg:text-center">
            <UserPhoto
              user={user}
              fallback={fallbackIcon}
              className={small ? 'size-12' : 'size-12 lg:size-16'}
            />
            <p className={`min-w-0 text-sm break-words text-ink-soft lg:max-w-full ${wordStyle}`}>
              {t('agency.welcome')}
              <span className="block text-base font-semibold text-ink">{user.name || user.email}</span>
            </p>
          </div>
          <nav aria-label={navLabel} className="grid gap-1">
            {shown.map(({
              to, label, icon: Icon, badge, section,
            }, index) => (
              <Fragment key={to}>
                {section !== shown[index - 1]?.section && (section ? (
                  <p className={`mt-3 px-3 text-sm font-semibold text-ink-soft ${wordStyle}`}>
                    {t(`menuSection.${section}`)}
                  </p>
                ) : index > 0 && <hr className="my-2 border-line" />)}
                <NavLink
                  to={section === 'transport' && company ? `${to}?company=${company}` : to}
                  end={to === home || to === '/'}
                  title={small ? t(label) : undefined}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `${itemStyle} ${itemPlace} ${isActive ? 'bg-brand-pale text-brand-deep' : 'hover:bg-canvas'}`}
                >
                  <Icon size={20} strokeWidth={1.75} className="flex-none" aria-hidden="true" />
                  <span className={wordStyle}>{t(label)}</span>
                  {Boolean(badge) && (
                    <>
                      <span
                        aria-hidden="true"
                        className={`grid h-6 min-w-6 place-items-center rounded-full bg-accent-deep px-1.5 text-sm font-semibold text-white tabular-nums ${small ? 'ml-auto lg:absolute lg:top-0 lg:right-0 lg:ml-0' : 'ml-auto'}`}
                      >
                        {badge}
                      </span>
                      <span className="sr-only">{t('passenger.unread', { count: badge })}</span>
                    </>
                  )}
                </NavLink>
              </Fragment>
            ))}
            <button
              type="button"
              className={`${itemStyle} ${itemPlace} hover:bg-canvas`}
              title={small ? t('common.signOut') : undefined}
              disabled={signingOut.busy}
              onClick={() => signingOut.run()}
            >
              <LogOut size={20} strokeWidth={1.75} className="flex-none" aria-hidden="true" />
              <span className={wordStyle}>{t('common.signOut')}</span>
            </button>
          </nav>
          <div className={`mt-4 flex flex-wrap items-center gap-x-4 ${small ? 'lg:hidden' : ''}`}>
            <LanguageButton />
            <ReportProblem className="link inline-flex min-h-11 items-center text-sm" />
          </div>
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
              <Suspense fallback={<Loading />}><Outlet context={context} /></Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  );
}

/** The newest notifications are loaded once here, for the number in the menu and for the pages. */
export interface NotificationsState {
  data: NotificationPage | undefined;
  loading: boolean;
  error: (Error & { code?: string }) | undefined;
  reload: () => void;
  setData: (next: NotificationPage) => void;
}

export const useNotifications = () => useOutletContext<NotificationsState>();

const useInbox = (hasInbox = true) => useLoad(
  hasInbox ? 'notifications' : null, () => api.listNotifications!(),
  { refresh: true, live: { events: ['notification:new'] } },
) as unknown as NotificationsState;

const withUnread = (links: DashboardLink[], { data }: NotificationsState) => links.map((link) => (
  link.label === 'passenger.notifications' ? { ...link, badge: data?.unread } : link));

export function OperatorLayout() {
  const { t } = useI18n();
  const notifications = useInbox(config.live);
  return (
    <DashboardLayout
      links={withUnread(operatorLinks, notifications)}
      context={notifications}
      navLabel={t('agency.nav')}
      fallbackIcon={Bus}
    />
  );
}

export function AgentLayout() {
  const { t } = useI18n();
  return (
    <DashboardLayout
      links={agentLinks}
      navLabel={t('agent.nav')}
      fallbackIcon={IdCard}
    />
  );
}

export function AdminLayout() {
  const { t } = useI18n();
  const notifications = useInbox(config.live);
  return (
    <DashboardLayout
      links={withUnread(adminLinks, notifications)}
      context={notifications}
      navLabel={t('admin.nav')}
      fallbackIcon={Building2}
    />
  );
}

/** Everyone can book a trip, so staff and admins can open this area too. */
export function PassengerLayout() {
  const { t } = useI18n();
  const notifications = useInbox();
  return (
    <DashboardLayout
      links={withUnread(passengerLinks, notifications)}
      navLabel={t('passenger.nav')}
      fallbackIcon={CircleUserRound}
      context={notifications}
    />
  );
}
