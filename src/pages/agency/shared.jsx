import { Link } from 'react-router';
import { LoadError, Loading, StatusTag } from '../../components/ui.jsx';
import { useLoad, useTitle } from '../../hooks.js';
import { useI18n } from '../../state/language.jsx';

export function PageHeading({ title, children }) {
  useTitle(title);
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 print:mb-3">
      <h1 className="text-2xl">{title}</h1>
      {children}
    </div>
  );
}

/** Load data for a page, and show it once it arrives. */
export function Loaded({ id, load, children }) {
  const result = useLoad(id, load, { refresh: true });
  if (result.loading) return <Loading />;
  if (result.error) return <LoadError error={result.error} onRetry={result.reload} />;
  return children(result.data, result);
}

export function Panel({
  title, action, children, className = '', id,
}) {
  return (
    <section id={id} className={`card min-w-0 overflow-hidden ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 className="text-lg">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function BookingRows({ bookings, empty }) {
  const { t, formatDateTime, seatMessage } = useI18n();
  if (!bookings.length) return <p className="p-5 text-ink-soft">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {bookings.map(({
        reference, contact, trip, seats, status,
      }) => (
        <li key={reference} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="min-w-0">
            <p className="font-semibold break-words">
              <Link className="link reference" to={`/agency/reservations/${reference}`}>
                {reference}
              </Link>
              {' '}{contact.name}
            </p>
            <p className="text-sm text-ink-soft">
              {t('trip.route', { from: trip.from.name, to: trip.to.name })}
              {' · '}{formatDateTime(trip.departure)}{' · '}{seatMessage('seat.list', seats)}
            </p>
          </div>
          <StatusTag status={status} />
        </li>
      ))}
    </ul>
  );
}

export function DepartureRows({ trips, empty }) {
  const { t, formatDateTime } = useI18n();
  if (!trips.length) return <p className="p-5 text-ink-soft">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {trips.map((trip) => {
        const route = t('trip.route', { from: trip.from.name, to: trip.to.name });
        const time = formatDateTime(trip.departure);
        return (
          <li key={trip.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <div>
              <p className="font-semibold">{route}</p>
              <p className="text-sm text-ink-soft">
                {time}{' · '}{t(`tripClass.${trip.travelClass}`)}
                {' · '}{t('agency.seatsBooked', { count: trip.booked })}
              </p>
            </div>
            <Link
              className="button button-quiet min-h-10 py-1.5"
              to={`/agency/trips/${trip.id}`}
              aria-label={t('agency.openListLabel', { route, time })}
            >
              {t('agency.passengerList')}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
