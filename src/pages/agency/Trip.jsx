import { Printer } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../../api/index.js';
import { Can } from '../../components/guards.tsx';
import { ErrorAlert, Field, StatusTag } from '../../components/ui.jsx';
import { PERMISSIONS } from '../../constants/permissions.ts';
import { hasDeparted } from '../../domain/booking.ts';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import { formatTime } from '../../domain/time.ts';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import {
  CrewFields, Loaded, PageHeading, Panel, Problem, Select, useChange, useStaffBase,
} from './shared.jsx';

function Passenger({ booking, onChange }) {
  const { t, formatMoney, seatMessage } = useI18n();
  const {
    reference, contact, seats, status, total, boarded,
  } = booking;
  const base = useStaffBase();
  const boarding = useAction(async (value) => onChange(await api.setBoarded(reference, value)));
  return (
    <li className="flex break-inside-avoid flex-wrap items-center justify-between gap-3 px-5 py-3">
      <div className="min-w-0">
        <p className="font-semibold">{seatMessage('seat.list', seats)}{' · '}{contact.name}</p>
        <p className="text-sm text-ink-soft">
          <Link className="link reference" to={`${base}/reservations/${reference}`}>{reference}</Link>
          {' · '}{contact.phone}{' · '}{formatMoney(total)}
        </p>
        {booking.needsSeats && <p className="text-sm font-semibold">{t('agency.needsSeats')}</p>}
        {boarding.error && <ErrorAlert error={boarding.error} title={t('agency.changeFailed')} />}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <StatusTag status={status} />
        {status === 'paid' && !booking.needsSeats && !booking.tripCancelled && (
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

/** Changes to this date only. The schedule stays as it is. */
function ManageTrip({ trip, fleet, onDone }) {
  const { t } = useI18n();
  const [form, setForm] = useState(() => ({
    time: formatTime(trip.departure), busId: trip.busId, driverIds: trip.driverIds,
  }));
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [saved, setSaved] = useState(false);
  const changing = useChange(() => api.changeTrip(trip.id, form), () => {
    setSaved(true);
    onDone();
  });
  const cancelling = useChange(() => api.cancelTrip(trip.id, { reason }), onDone);
  const set = (change) => {
    setSaved(false);
    setForm({ ...form, ...change });
  };
  return (
    <div className="mt-6 grid items-start gap-6 lg:grid-cols-2 print:hidden">
      <Panel title={t('agency.changeTrip')}>
        <form
          noValidate
          className="grid gap-4 p-5"
          onSubmit={(event) => {
            event.preventDefault();
            changing.run();
          }}
        >
          <Field
            label={t('trip.departure')}
            type="time"
            value={form.time}
            error={changing.errors.time}
            onChange={(event) => set({ time: event.target.value })}
          />
          <Select
            label={t('agency.bus')}
            options={fleet.buses.filter((bus) => bus.active || bus.id === trip.busId)
              .map((bus) => [bus.id, `${bus.plate} · ${t(`tripClass.${bus.travelClass}`)}`])}
            value={form.busId}
            error={changing.errors.busId}
            onChange={(event) => set({ busId: event.target.value })}
          />
          <CrewFields
            drivers={fleet.drivers}
            value={form.driverIds}
            error={changing.errors.driverIds}
            onChange={(driverIds) => set({ driverIds })}
          />
          <p className="text-sm text-ink-soft">{t('agency.tellPassengers')}</p>
          <Problem error={changing.error} />
          <p role="status" className="font-semibold">{saved && t('agency.saved')}</p>
          <button type="submit" className="button" disabled={changing.busy}>{t('agency.save')}</button>
        </form>
      </Panel>
      <Panel title={t('agency.cancelTrip')}>
        <div className="grid gap-4 p-5">
          <p className="text-sm">{t('agency.cancelTripText')}</p>
          <Field
            label={t('agency.reason')}
            value={reason}
            error={cancelling.errors.reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <Problem error={cancelling.error} />
          {confirming && <p role="status" className="font-semibold">{t('agency.confirmCancel')}</p>}
          <button
            type="button"
            className="button button-quiet"
            disabled={cancelling.busy}
            onClick={() => {
              if (confirming) cancelling.run();
              setConfirming(!confirming);
            }}
          >
            {confirming ? t('agency.yesCancel') : t('agency.cancelTrip')}
          </button>
        </div>
      </Panel>
    </div>
  );
}

function PassengerList({ data, result }) {
  const { t, formatDateTime } = useI18n();
  const {
    trip, passengers, createdAt, fleet,
  } = data;
  const bus = fleet.buses.find((item) => item.id === trip.busId);
  const crew = fleet.drivers.filter((driver) => trip.driverIds?.includes(driver.id));
  const reload = async () => result.setData(await loadTrip(trip.id));
  const open = !trip.cancelled && !hasDeparted(trip);
  const replace = (booking) => result.setData({
    ...data,
    passengers: passengers.map((item) => (item.reference === booking.reference ? booking : item)),
  });
  const total = passengers.reduce((sum, item) => sum + item.seats.length, 0);
  const base = useStaffBase();
  return (
    <>
      <p className="mb-1 text-lg">
        {t('trip.route', { from: trip.from.name, to: trip.to.name })}
        {' · '}{formatDateTime(trip.departure)}{' · '}{t(`tripClass.${trip.travelClass}`)}
      </p>
      {bus && (
        <p className="mb-1">
          {t('agency.busAndDrivers', { bus: bus.plate, drivers: crew.map((driver) => driver.name).join(', ') })}
        </p>
      )}
      {trip.cancelled && (
        <p className="mb-3 rounded-xl bg-accent-pale p-4 font-semibold">{t('agency.tripCancelled')}</p>
      )}
      <p className="mb-4 text-sm text-ink-soft">
        {t('agency.listCreated', { date: formatDateTime(createdAt) })}
      </p>
      <div className="mb-5 flex flex-wrap gap-3 print:hidden">
        <button type="button" className="button" onClick={() => window.print()}>
          <Printer size={18} aria-hidden="true" />
          {t('agency.print')}
        </button>
        {open && (
          <Link className="button button-quiet" to={`${base}/new-booking?trip=${trip.id}`}>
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
      {open && trip.scheduleId && (
        // Ticket agents board passengers but do not change trips.
        <Can permission={PERMISSIONS.TRIPS_MANAGE}>
          <ManageTrip key={`${trip.departure}-${trip.busId}`} trip={trip} fleet={fleet} onDone={reload} />
        </Can>
      )}
    </>
  );
}

async function loadTrip(id) {
  const [data, fleet] = await Promise.all([api.getAgencyTrip(id), api.getFleet()]);
  return { ...data, fleet };
}

export function Trip() {
  const { t } = useI18n();
  const { tripId } = useParams();
  return (
    <>
      <PageHeading title={t('agency.passengerList')} />
      <Loaded key={tripId} id={`agency-trip-${tripId}`} load={() => loadTrip(tripId)} live={bookingUpdates}>
        {(data, result) => <PassengerList data={data} result={result} />}
      </Loaded>
    </>
  );
}
