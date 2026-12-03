import { Printer } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { api } from '../../api/index.js';
import { ErrorAlert, StatusTag } from '../../components/ui.jsx';
import { hasDeparted } from '../../domain/booking.js';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.jsx';
import { Loaded, PageHeading, Panel } from './shared.jsx';

function Passenger({ booking, onChange }) {
  const { t, formatMoney, seatMessage } = useI18n();
  const {
    reference, contact, seats, status, total, boarded,
  } = booking;
  const boarding = useAction(async (value) => onChange(await api.setBoarded(reference, value)));
  return (
    <li className="flex break-inside-avoid flex-wrap items-center justify-between gap-3 px-5 py-3">
      <div className="min-w-0">
        <p className="font-semibold">{seatMessage('seat.list', seats)}{' · '}{contact.name}</p>
        <p className="text-sm text-ink-soft">
          <Link className="link reference" to={`/agency/reservations/${reference}`}>{reference}</Link>
          {' · '}{contact.phone}{' · '}{formatMoney(total)}
        </p>
        {boarding.error && <ErrorAlert error={boarding.error} title={t('agency.changeFailed')} />}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <StatusTag status={status} />
        {status === 'paid' && (
          <label className="flex min-h-11 items-center gap-2 font-medium">
            <input
              type="checkbox"
              className="size-5"
              checked={boarded}
              disabled={boarding.busy}
              aria-label={t('agency.boardedLabel', { name: contact.name })}
              onChange={(event) => boarding.run(event.target.checked)}
            />
            {t('agency.boarded')}
          </label>
        )}
      </div>
    </li>
  );
}

function PassengerList({ data, result }) {
  const { t, formatDateTime } = useI18n();
  const { trip, passengers, createdAt } = data;
  const replace = (booking) => result.setData({
    ...data,
    passengers: passengers.map((item) => (item.reference === booking.reference ? booking : item)),
  });
  const total = passengers.reduce((sum, item) => sum + item.seats.length, 0);
  return (
    <>
      <p className="mb-1 text-lg">
        {t('trip.route', { from: trip.from.name, to: trip.to.name })}
        {' · '}{formatDateTime(trip.departure)}{' · '}{t(`tripClass.${trip.travelClass}`)}
      </p>
      <p className="mb-4 text-sm text-ink-soft">
        {t('agency.listCreated', { date: formatDateTime(createdAt) })}
      </p>
      <div className="mb-5 flex flex-wrap gap-3 print:hidden">
        <button type="button" className="button" onClick={() => window.print()}>
          <Printer size={18} aria-hidden="true" />
          {t('agency.print')}
        </button>
        {!hasDeparted(trip) && (
          <Link className="button button-quiet" to={`/agency/new-booking?trip=${trip.id}`}>
            {t('agency.newBooking')}
          </Link>
        )}
      </div>
      <Panel title={t('agency.seatsBooked', { count: total })}>
        {passengers.length === 0
          ? <p className="p-5 text-ink-soft">{t('agency.noPassengers')}</p>
          : (
            <ul className="divide-y divide-line">
              {passengers.map((booking) => (
                <Passenger key={booking.reference} booking={booking} onChange={replace} />
              ))}
            </ul>
          )}
      </Panel>
    </>
  );
}

export function Trip() {
  const { t } = useI18n();
  const { tripId } = useParams();
  return (
    <>
      <PageHeading title={t('agency.passengerList')} />
      <Loaded key={tripId} id={`agency-trip-${tripId}`} load={() => api.getAgencyTrip(tripId)}>
        {(data, result) => <PassengerList data={data} result={result} />}
      </Loaded>
    </>
  );
}
