import {
  Ban, BellRing, CalendarClock, CircleAlert, CircleCheck, Clock, Hand, Ticket, TicketCheck, Undo2,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { EmptyState } from '../../components/common/EmptyState.tsx';
import { useNotifications } from '../../components/DashboardLayout.tsx';
import { ErrorAlert, LoadError, Loading, Pagination } from '../../components/ui.jsx';
import { useAction, usePaging } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import type { Notification, NotificationType } from '../../types/domain.ts';
import { PageHeading } from '../agency/shared.jsx';

const PAGE_SIZE = 15;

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
};

export function NotificationRow({
  item, onChange, compact = false,
}: {
  item: Notification;
  onChange: (all: Notification[]) => void;
  /** Shorter, for the overview. */
  compact?: boolean;
}) {
  const { t, formatMoney, formatDateTime } = useI18n();
  const Icon = icons[item.type] ?? BellRing;
  const booking = item.reference ?? ('bookingId' in item ? item.bookingId : null);
  const title = t(`notificationTitle.${item.type}`);
  const time = (
    <time className="text-sm text-ink-soft tabular-nums" dateTime={item.at}>
      {formatDateTime(item.at)}
    </time>
  );
  const reading = useAction(async () =>
    onChange(await api.markNotificationsRead!([item.id]) as Notification[]));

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
            {/* Opening the booking it is about also marks it as read. */}
            {booking === null ? title : (
              <Link
                className="link"
                to={`/bookings/${booking}`}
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
            {item.reference === null && <p className="mt-0.5" lang="en">{item.body}</p>}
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

export function Notifications() {
  const { t } = useI18n();
  const {
    data, loading, error, reload, setData,
  } = useNotifications();
  const [onlyUnread, setOnlyUnread] = useState(false);
  const readingAll = useAction(async () =>
    setData(await api.markNotificationsRead!() as Notification[]));
  const unread = data?.filter((item) => !item.read) ?? [];
  const {
    shown, page, pageCount, setPage, changePage, listRef,
  } = usePaging(onlyUnread ? unread : data ?? [], PAGE_SIZE);

  function filter(next: boolean) {
    setOnlyUnread(next);
    setPage(1);
  }

  return (
    <>
      <PageHeading title={t('passenger.notifications')}>
        {unread.length > 0 && (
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
              onClick={() => filter(false)}
            >
              {t('passenger.all', { count: data.length })}
            </button>
            <button
              type="button"
              className="choice px-4 py-2"
              aria-pressed={onlyUnread}
              onClick={() => filter(true)}
            >
              {t('passenger.unreadOnly', { count: unread.length })}
            </button>
          </div>
          <p role="status" className="sr-only">{t('passenger.unread', { count: unread.length })}</p>
          {shown.length > 0
            ? (
              <ul
                ref={listRef}
                tabIndex={-1}
                className="card divide-y divide-line overflow-hidden focus:outline-none"
              >
                {shown.map((item) => (
                  <NotificationRow key={item.id} item={item} onChange={setData} />
                ))}
              </ul>
            )
            : (
              <EmptyState title={t(onlyUnread ? 'passenger.allRead' : 'passenger.noNotifications')}>
                <p>{t('passenger.notificationsText')}</p>
              </EmptyState>
            )}
          {pageCount > 1 && (
            <Pagination page={page} pageCount={pageCount} onChange={changePage} label={t('passenger.notifications')} />
          )}
        </>
      )}
    </>
  );
}
