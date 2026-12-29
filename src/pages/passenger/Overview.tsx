import {
  Armchair, CalendarCheck, CircleX, Ticket,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { EmptyState } from '../../components/common/EmptyState.tsx';
import { Skeleton } from '../../components/common/Skeleton.tsx';
import { StatCards } from '../../components/common/StatCards.tsx';
import { BookingTag, RecordTag } from '../../components/common/Tag.tsx';
import { useNotifications } from '../../components/DashboardLayout.tsx';
import { SearchForm } from '../../components/SearchForm.jsx';
import { LoadError } from '../../components/ui.jsx';
import { config } from '../../config.ts';
import { currentTrips, travelStats } from '../../domain/booking.ts';
import { bookingUpdates, myBookingUpdates } from '../../domain/liveUpdates.ts';
import { addDays, localDate } from '../../domain/time.ts';
import { useLoad, useTitle } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import { useSession } from '../../state/session.tsx';
import type { Booking, PaymentRecord, User } from '../../types/domain.ts';
import { Panel } from '../agency/shared.jsx';
import { NotificationRow } from './Notifications.tsx';
import { replaceBooking, TripItem } from './Trips.tsx';

const RECENT = 3;

interface Loading<T> {
  data: T[] | undefined;
  error: (Error & { code?: string }) | undefined;
  reload: () => void;
}

/** A short list with a link to the whole page. Each part loads, and can fail, on its own. */
function Recent<T>({
  title, to, source, empty, className, children,
}: {
  title: string;
  to: string;
  source: Loading<T>;
  empty: string;
  className?: string;
  children: (items: T[]) => ReactNode;
}) {
  const { t } = useI18n();
  let body: ReactNode;
  if (source.error) {
    body = (
      <div className="px-5"><LoadError error={source.error} onRetry={source.reload} /></div>
    );
  } else if (!source.data) {
    body = (
      <div role="status" className="grid gap-3 p-5">
        <span className="sr-only">{t('common.loading')}</span>
        {Array.from({ length: RECENT }, (_, index) => <Skeleton key={index} className="h-10" />)}
      </div>
    );
  } else if (!source.data.length) body = <p className="p-5 text-ink-soft">{empty}</p>;
  else body = <ul className="divide-y divide-line">{children(source.data.slice(0, RECENT))}</ul>;
  return (
    <Panel
      title={title}
      className={className}
      action={(
        <Link className="link text-sm" to={to} aria-label={t('passenger.viewAllLabel', { title })}>
          {t('passenger.viewAll')}
        </Link>
      )}
    >
      {body}
    </Panel>
  );
}

const rowStyle = 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3';

function QuickBooking({ bookings }: { bookings: Booking[] }) {
  const { t } = useI18n();
  // Start from the last route they booked, because people often repeat a trip.
  const [initial] = useState(() => {
    const [last] = bookings.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      from: last?.trip.from.id ?? 'douala',
      to: last?.trip.to.id ?? 'yaounde',
      date: addDays(localDate(), 1),
      passengers: config.minPassengers,
    };
  });
  return (
    <section aria-labelledby="quick-title">
      <h2 id="quick-title" className="mb-3 text-xl">{t('passenger.quickTitle')}</h2>
      <SearchForm initial={initial} narrow />
    </section>
  );
}

export function Overview() {
  const { t, formatMoney, formatDateTime } = useI18n();
  useTitle(t('passenger.overview'));
  const { user } = useSession() as { user: User };
  const loaded = useLoad('bookings', api.listBookings!, { refresh: true, live: myBookingUpdates });
  const bookings = loaded as unknown as Loading<Booking>;
  const payments = useLoad(
    'payments', api.listPayments!, { refresh: true, live: bookingUpdates },
  ) as unknown as Loading<PaymentRecord>;
  const notifications = useNotifications();

  const stats = bookings.data && travelStats(bookings.data);
  const [next] = currentTrips(bookings.data ?? []);
  const byDate = {
    ...bookings,
    data: bookings.data?.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl">
          {user.name
            ? t('passenger.welcomeName', { name: user.name })
            : t('passenger.welcome')}
        </h1>
        <p className="mt-1 text-ink-soft">{t('passenger.intro')}</p>
      </div>

      {!user.verified && (
        <p className="mb-6 rounded-xl bg-accent-pale p-4">
          {t('passenger.unverified')}{' '}
          <Link className="link" to="/verify-email?next=/passenger/dashboard">
            {t('account.verifyEmail')}
          </Link>
        </p>
      )}

      <StatCards
        stats={[
          { key: 'total', label: t('passenger.totalBookings'), value: stats?.total ?? '–', icon: Ticket },
          { key: 'upcoming', label: t('passenger.upcomingTrips'), value: stats?.upcoming ?? '–', icon: Armchair },
          { key: 'completed', label: t('passenger.completedTrips'), value: stats?.completed ?? '–', icon: CalendarCheck },
          { key: 'cancelled', label: t('passenger.cancelledTrips'), value: stats?.cancelled ?? '–', icon: CircleX },
        ]}
      />

      <div className="grid items-start gap-6 xl:grid-cols-[1fr_24rem]">
        <div className="grid min-w-0 gap-6">
          <section aria-labelledby="next-title">
            <h2 id="next-title" className="mb-3 text-xl">{t('passenger.nextTrip')}</h2>
            {bookings.error && (
              <LoadError
                error={bookings.error}
                onRetry={bookings.reload}
                title={t('account.bookingsFailed')}
              />
            )}
            {!bookings.data && !bookings.error && (
              <div role="status">
                <span className="sr-only">{t('account.bookingsLoading')}</span>
                <Skeleton className="h-48" />
              </div>
            )}
            {bookings.data && (next
              ? (
                <ul>
                  <TripItem
                    booking={next}
                    onChange={(changed) =>
                      loaded.setData(replaceBooking(bookings.data ?? [], changed))}
                    headingLevel="h3"
                  />
                </ul>
              )
              : (
                <EmptyState title={t('account.noUpcoming')} headingLevel="h3">
                  <p>{t('account.findTrip')}</p>
                </EmptyState>
              ))}
          </section>
          <Recent
            title={t('passenger.recentBookings')}
            to="/passenger/bookings"
            source={byDate}
            empty={t('passenger.noBookings')}
          >
            {(items) => items.map((booking) => (
              <li key={booking.reference} className={rowStyle}>
                <div className="min-w-0">
                  <Link className="link" to={`/bookings/${booking.reference}`}>
                    {t('trip.route', { from: booking.trip.from.name, to: booking.trip.to.name })}
                    {', '}<span className="reference">{booking.reference}</span>
                  </Link>
                  <p className="text-sm text-ink-soft">{formatDateTime(booking.trip.departure)}</p>
                </div>
                <BookingTag booking={booking} />
              </li>
            ))}
          </Recent>
          <Recent
            title={t('passenger.recentPayments')}
            to="/passenger/payments"
            source={payments}
            empty={t('account.noneRecorded')}
          >
            {(items) => items.map((payment) => (
              <li key={payment.id} className={rowStyle}>
                <div className="min-w-0">
                  <p className="font-semibold tabular-nums">{formatMoney(payment.amount)}</p>
                  <p className="text-sm text-ink-soft">
                    {t(`paymentBy.${payment.method}`)}{', '}{formatDateTime(payment.createdAt)}
                  </p>
                </div>
                <RecordTag status={payment.status} />
              </li>
            ))}
          </Recent>
        </div>
        <div className="grid min-w-0 gap-6">
          {(bookings.data || bookings.error) && <QuickBooking bookings={bookings.data ?? []} />}
          <Recent
            title={t('passenger.notifications')}
            to="/passenger/notifications"
            source={{ ...notifications, data: notifications.data?.items }}
            empty={t('passenger.noNotifications')}
          >
            {(items) => items.map((item) => (
              <NotificationRow key={item.id} item={item} onChange={notifications.setData} compact />
            ))}
          </Recent>
        </div>
      </div>
    </>
  );
}
