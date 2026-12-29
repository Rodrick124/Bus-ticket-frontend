import {
  Ban, BellRing, Building2, CalendarClock, CircleAlert, CircleCheck, Clock, Hand, HandCoins, Landmark,
  Percent, Ticket, TicketCheck, Undo2, Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useRef } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { api } from '../../api/index.js';
import { EmptyState } from '../../components/common/EmptyState.tsx';
import { useNotifications, type NotificationsState } from '../../components/DashboardLayout.tsx';
import { ErrorAlert, LoadError, Loading, Pagination } from '../../components/ui.jsx';
import { useAction, useLoad } from '../../hooks.js';
import { notificationPath } from '../../domain/notifications.ts';
import { useI18n } from '../../state/language.tsx';
import { useSession } from '../../state/session.tsx';
import type { Notification, NotificationPage, NotificationType } from '../../types/domain.ts';
import { PageHeading } from '../agency/shared.jsx';

const icons: Record<NotificationType, LucideIcon> = {
  booked: Ticket,
  paid: CircleCheck,
  paymentFailed: CircleAlert,
  reminder: BellRing,
  changed: CalendarClock,
  tripCancelled: Ban,
  cancelled: Ban,
  expired: Clock,
  refundDue: Undo2,
  refunded: Wallet,
  welcome: Hand,
  confirmed: CircleCheck,
  ticketReady: TicketCheck,
  newBooking: Ticket,
  paidCancelled: Ban,
  payoutDue: HandCoins,
  companyStatus: Building2,
  application: Building2,
  accountReview: Landmark,
  settlement: Percent,
};

export function NotificationRow({
  item, onChange, compact = false,
}: {
  item: Notification;
  /** Gets the first page again. */
  onChange: (first: NotificationPage) => void;
  /** Shorter, for the overview. */
  compact?: boolean;
}) {
  const { t, formatMoney, formatDateTime } = useI18n();
  const { user } = useSession();
  const Icon = icons[item.type] ?? BellRing;
  const path = notificationPath(item, user?.role);
  const title = t(`notificationTitle.${item.type}`);
  const time = (
    <time className="text-sm text-ink-soft tabular-nums" dateTime={item.at}>
      {formatDateTime(item.at)}
    </time>
  );
  const reading = useAction(async () =>
    onChange(await api.markNotificationsRead!([item.id]) as NotificationPage));

  return (
    <li className={`flex gap-4 px-5 py-3 ${item.read ? '' : 'bg-brand-pale/50'}`}>
      <span
        className={`grid size-10 flex-none place-items-center rounded-xl ${item.read ? 'bg-canvas text-ink-soft' : 'bg-white text-brand-deep'}`}
      >
        <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p className={item.read ? 'font-medium' : 'font-semibold'}>
            {/* Opening what it is about also marks it as read. */}
            {path === null ? title : (
              <Link
                className="link"
                to={path}
                onClick={() => { if (!item.read) reading.run(); }}
              >
                {title}
              </Link>
            )}
            {!item.read && (
              <span className="ml-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-deep">
                <span className="size-2 rounded-full bg-accent-deep" aria-hidden="true" />
                {t('passenger.new')}
              </span>
            )}
          </p>
          {!compact && time}
        </div>
        {!compact && (
          <div className="flex flex-col items-start gap-x-6 sm:flex-row sm:justify-between">
            {item.reference === null && <p className="mt-0.5" lang={user?.language}>{item.body}</p>}
            {item.reference !== null && (
              <p className="mt-0.5">
                {t(`notificationText.${item.type}`, {
                  from: item.from,
                  to: item.to,
                  operator: item.operator,
                  date: formatDateTime(item.departure),
                  total: formatMoney(item.amount),
                  reference: item.reference,
                })}
              </p>
            )}
            {!item.read && (
              <button
                type="button"
                className="link min-h-9 flex-none text-sm"
                disabled={reading.busy}
                aria-label={t('passenger.markReadLabel', {
                  title, reference: item.reference ?? formatDateTime(item.at),
                })}
                onClick={() => reading.run()}
              >
                {t('passenger.markRead')}
              </button>
            )}
          </div>
        )}
        {compact && (
          <p className="mt-1 text-sm text-ink-soft">
            {time}
            {item.reference && <>{', '}<span className="reference">{item.reference}</span></>}
          </p>
        )}
      </div>
    </li>
  );
}

/** Each role finds its own news here, in its own dashboard. */
export function Notifications() {
  const { t } = useI18n();
  const isPassengerPage = useLocation().pathname.startsWith('/passenger');
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const onlyUnread = params.get('show') === 'unread';
  const listRef = useRef<HTMLUListElement>(null);
  // The first page is the one the menu's number comes from. Others are loaded here.
  const first = useNotifications();
  const isFirst = page === 1 && !onlyUnread;
  const load = () => api.listNotifications!({ page, onlyUnread }) as Promise<NotificationPage>;
  const other = useLoad(
    isFirst ? null : `notifications-${page}-${onlyUnread}`, load,
    { refresh: true, live: { events: ['notification:new'] } },
  ) as unknown as NotificationsState;
  const {
    data, loading, error, reload,
  } = isFirst ? first : other;
  const unread = first.data?.unread ?? 0;

  function show(next: { page?: number; onlyUnread?: boolean }) {
    const wanted = { page: 1, onlyUnread, ...next };
    setParams({
      ...(wanted.onlyUnread && { show: 'unread' }),
      ...(wanted.page > 1 && { page: String(wanted.page) }),
    }, { replace: true });
  }

  async function changed(newest: NotificationPage) {
    first.setData(newest);
    if (isFirst) return;
    const now = await load();
    // Reading the last ones of a page takes them off the list of unread ones.
    if (now.items.length === 0 && page > 1) show({ page: now.pageCount });
    else other.setData(now);
  }
  const readingAll = useAction(async () =>
    changed(await api.markNotificationsRead!() as NotificationPage));

  return (
    <>
      <PageHeading title={t('passenger.notifications')}>
        {unread > 0 && (
          <button
            type="button"
            className="button button-quiet"
            disabled={readingAll.busy}
            onClick={() => readingAll.run()}
          >
            {t('passenger.markAllRead')}
          </button>
        )}
      </PageHeading>
      {loading && <Loading />}
      {error && <LoadError error={error} onRetry={reload} />}
      {readingAll.error && (
        <div className="mb-4">
          <ErrorAlert error={readingAll.error} title={t('agency.changeFailed')} />
        </div>
      )}
      {data && (
        <>
          <div role="group" aria-label={t('passenger.showNotifications')} className="mb-5 flex gap-2">
            <button
              type="button"
              className="choice px-4 py-2"
              aria-pressed={!onlyUnread}
              onClick={() => show({ onlyUnread: false })}
            >
              {t('passenger.all', { count: first.data?.total ?? 0 })}
            </button>
            <button
              type="button"
              className="choice px-4 py-2"
              aria-pressed={onlyUnread}
              onClick={() => show({ onlyUnread: true })}
            >
              {t('passenger.unreadOnly', { count: unread })}
            </button>
          </div>
          <p role="status" className="sr-only">{t('passenger.unread', { count: unread })}</p>
          {data.items.length > 0
            ? (
              <ul
                ref={listRef}
                tabIndex={-1}
                className="card divide-y divide-line overflow-hidden focus:outline-none"
              >
                {data.items.map((item) => (
                  <NotificationRow key={item.id} item={item} onChange={changed} />
                ))}
              </ul>
            )
            : (
              <EmptyState title={t(onlyUnread ? 'passenger.allRead' : 'passenger.noNotifications')}>
                <p>{t(isPassengerPage ? 'passenger.notificationsText' : 'staffNotifications.empty')}</p>
              </EmptyState>
            )}
          {data.pageCount > 1 && (
            <Pagination
              page={Math.min(page, data.pageCount)}
              pageCount={data.pageCount}
              label={t('passenger.notifications')}
              onChange={(next: number) => {
                show({ page: next });
                listRef.current?.focus({ preventScroll: true });
                listRef.current?.scrollIntoView();
              }}
            />
          )}
        </>
      )}
    </>
  );
}
