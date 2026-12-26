import { Clock, CreditCard, Search } from 'lucide-react';
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { CancelBooking, DownloadBooking } from '../../components/BookingActions.tsx';
import { EmptyState } from '../../components/common/EmptyState.tsx';
import { TripTag } from '../../components/common/Tag.tsx';
import { useNotifications } from '../../components/DashboardLayout.tsx';
import { TripTimeline } from '../../components/TripCard.jsx';
import {
  canPayOnline, canTravelerCancel, currentTrips, hasDeparted, isOverdue, isTicket,
} from '../../domain/booking.ts';
import { myBookingUpdates } from '../../domain/liveUpdates.ts';
import { tripUrl } from '../../domain/search.ts';
import { useI18n } from '../../state/language.tsx';
import type { Booking } from '../../types/domain.ts';
import { Loaded, PageHeading } from '../agency/shared.jsx';

export function SearchLink() {
  const { t } = useI18n();
  return (
    <Link className="button button-accent" to="/">
      <Search size={18} aria-hidden="true" />
      {t('common.searchTrip')}
    </Link>
  );
}

export const replaceBooking = (bookings: Booking[], next: Booking) =>
  bookings.map((booking) => (booking.reference === next.reference ? next : booking));

/** What an unpaid booking still needs. */
function PaymentNote({ booking }: { booking: Booking }) {
  const { t, formatDateTime } = useI18n();
  if (booking.tripCancelled) {
    return <p className="mt-4 text-sm font-semibold">{t('account.tripCancelled')}</p>;
  }
  if (booking.status !== 'reserved') return null;
  let text = t('account.payAtCounter');
  if (booking.paymentDeadline) {
    text = isOverdue(booking)
      ? t('account.deadlinePassed')
      : t('account.payBy', { date: formatDateTime(booking.paymentDeadline) });
  }
  return (
    <p className="mt-4 flex gap-2 text-sm font-semibold">
      <Clock size={16} className="mt-0.5 flex-none" aria-hidden="true" />
      {text}
    </p>
  );
}

/** One coming trip, with everything the passenger can do about it. */
export function TripItem({
  booking, onChange, headingLevel: Heading = 'h2',
}: {
  booking: Booking;
  onChange: (booking: Booking) => void;
  headingLevel?: 'h2' | 'h3';
}) {
  const {
    t, rich, seatMessage, agencyLine,
  } = useI18n();
  const { setData } = useNotifications();
  const { trip, seats, reference } = booking;
  const small = 'min-h-11 px-3 py-2 text-sm';

  async function handleCancelled(cancelled: Booking) {
    onChange(cancelled);
    // Cancelling makes a notification. Without this, the number in the menu is a minute late.
    try {
      setData(await api.listNotifications!());
    } catch {
      // The next quiet update gets it.
    }
  }

  return (
    <li className="card @container flex min-w-0 flex-col overflow-hidden">
      <div className="flex-1 p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <Heading className="text-lg font-semibold">
              {t('trip.route', { from: trip.from.name, to: trip.to.name })}
            </Heading>
            <p className="text-sm text-ink-soft">
              {agencyLine(trip)}
            </p>
          </div>
          <TripTag booking={booking} />
        </div>
        <TripTimeline trip={trip} />
        <p className="mt-5 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-soft">
          <span>{seatMessage('seat.list', seats)}</span>
          <span>
            {rich('account.reference', { reference }, {
              ref: (text) => <span className="reference font-medium text-ink">{text}</span>,
            })}
          </span>
        </p>
        <PaymentNote booking={booking} />
      </div>
      <div className="flex flex-wrap gap-2 border-t border-line bg-canvas p-4 *:grow sm:px-6 @sm:grid @sm:grid-cols-2 @2xl:flex @2xl:*:grow-0">
        {canPayOnline(booking) && (
          <Link
            className={`button button-accent ${small}`}
            to={`/bookings/${reference}/pay`}
            aria-label={`${t('booking.payNow')} ${reference}`}
          >
            <CreditCard size={18} aria-hidden="true" />
            {t('booking.payNow')}
          </Link>
        )}
        <Link
          className={`button ${canPayOnline(booking) ? 'button-quiet' : ''} ${small}`}
          to={`/bookings/${reference}`}
          aria-label={t(isTicket(booking) ? 'passenger.viewTicketLabel' : 'account.viewLabel', {
            reference,
          })}
        >
          {t(isTicket(booking) ? 'passenger.viewTicket' : 'account.view')}
        </Link>
        {isTicket(booking) && (
          <DownloadBooking booking={booking} describe className={`button button-quiet ${small}`} />
        )}
        {!booking.tripCancelled && !hasDeparted(trip) && (
          <Link
            className={`button button-quiet ${small}`}
            to={tripUrl(trip)}
            aria-label={`${t('passenger.viewTrip')} ${reference}`}
          >
            {t('passenger.viewTrip')}
          </Link>
        )}
        {canTravelerCancel(booking) && !booking.tripCancelled && (
          <CancelBooking
            booking={booking}
            onChange={handleCancelled}
            describe
            className={`button button-quiet ${small}`}
          />
        )}
      </div>
    </li>
  );
}

export function MyTrips() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('passenger.trips')}><SearchLink /></PageHeading>
      <Loaded id="bookings" live={myBookingUpdates} load={api.listBookings!} title={t('account.bookingsFailed')}>
        {(data, { setData }) => {
          const bookings = data as Booking[];
          const trips = currentTrips(bookings);
          if (!trips.length) {
            return (
              <EmptyState
                title={t('account.noUpcoming')}
                action={<Link className="link" to="/passenger/bookings">{t('passenger.pastTrips')}</Link>}
              >
                <p>{t('account.findTrip')}</p>
              </EmptyState>
            );
          }
          return (
            <ul className="grid gap-4 xl:grid-cols-2">
              {trips.map((booking) => (
                <TripItem key={booking.reference} booking={booking} onChange={(next) => setData(replaceBooking(bookings, next))} />
              ))}
            </ul>
          );
        }}
      </Loaded>
    </>
  );
}
