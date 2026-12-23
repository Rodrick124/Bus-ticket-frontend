import { Printer } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../../api/index.js';
import { BookingQr, DownloadBooking } from '../../components/BookingActions.tsx';
import { SeatLegend, SeatPicker } from '../../components/SeatPicker.jsx';
import { Field, StatusTag } from '../../components/ui.jsx';
import {
  holdsSeats, isReplacementTrip, isSimilarTrip, isTicket, needsOverride,
} from '../../domain/booking.ts';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import { formatTime, localDate } from '../../domain/time.ts';
import { useLoad } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import {
  Loaded, PageHeading, Panel, Problem, useChange, useStaffBase,
} from './shared.jsx';
import { COUNTER_METHODS } from './NewBooking.jsx';

const noOverride = { called: false, reason: '' };

/** Shown before a change that the rules block. Staff must phone the passenger first. */
function Override({ phone, value, onChange }) {
  const { t } = useI18n();
  return (
    <fieldset className="grid gap-3 rounded-xl border border-accent-deep bg-accent-pale p-4">
      <legend className="sr-only">{t('agency.outsideRules')}</legend>
      <p className="font-semibold">{t('agency.callFirst', { phone })}</p>
      <label className="flex min-h-9 items-center gap-3">
        <input
          type="checkbox"
          className="size-5"
          checked={value.called}
          onChange={(event) => onChange({ ...value, called: event.target.checked })}
        />
        {t('agency.iCalled')}
      </label>
      <Field
        label={t('agency.reason')}
        value={value.reason}
        onChange={(event) => onChange({ ...value, reason: event.target.value })}
      />
    </fieldset>
  );
}

export function Payment({
  booking, onChange, admin, title, submit = api.recordPayment,
}) {
  const { t, formatMoney } = useI18n();
  const [form, setForm] = useState(() => ({
    amount: String(booking.total),
    receipt: '',
    receivedAt: `${localDate()}T${formatTime(new Date())}`,
    method: 'cash',
    reason: '',
  }));
  const paying = useChange(() => submit(booking.reference, form), onChange);
  const bind = (name) => ({
    name,
    value: form[name],
    error: paying.errors[name],
    onChange: (event) => setForm({ ...form, [name]: event.target.value }),
  });
  return (
    <Panel title={title ?? t('agency.recordPayment')} className="print:hidden">
      <form
        noValidate
        className="grid gap-4 p-5"
        onSubmit={(event) => {
          event.preventDefault();
          paying.run();
        }}
      >
        <p>{t('agency.amountDue', { total: formatMoney(booking.total) })}</p>
        <Field label={t('agency.amount')} type="number" {...bind('amount')} />
        {!admin && (
          <Field as="select" label={t('agent.payment')} {...bind('method')}>
            {COUNTER_METHODS.map((method) => (
              <option key={method} value={method}>{t(`paymentMethod.${method}`)}</option>
            ))}
          </Field>
        )}
        <Field
          label={t(form.method === 'cash' ? 'agency.receipt' : 'agent.transaction')}
          autoComplete="off"
          {...bind('receipt')}
        />
        <Field label={t('agency.receivedAt')} type="datetime-local" {...bind('receivedAt')} />
        {admin && <Field label={t('agency.reason')} {...bind('reason')} />}
        <Problem error={paying.error} />
        <button type="submit" className="button" disabled={paying.busy}>
          {title ?? t('agency.recordPayment')}
        </button>
      </form>
    </Panel>
  );
}

function Cancel({ booking, onChange }) {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  const [override, setOverride] = useState(noOverride);
  const [confirming, setConfirming] = useState(false);
  const forced = needsOverride(booking);
  const cancelling = useChange(
    () => api.cancelAgencyBooking(booking.reference, { reason, override }),
    onChange,
  );
  return (
    <Panel title={t('booking.cancel')}>
      <div className="grid gap-4 p-5">
        {booking.status === 'paid' && <p className="text-sm">{t('agency.paidCancel')}</p>}
        {forced
          ? <Override phone={booking.contact.phone} value={override} onChange={setOverride} />
          : (
            <Field
              label={t('agency.reason')}
              value={reason}
              error={cancelling.errors.reason}
              onChange={(event) => setReason(event.target.value)}
            />
          )}
        <Problem error={cancelling.error} />
        {/* Cancelling cannot be undone, so it takes a second click. */}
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
          {confirming ? t('agency.yesCancel') : t('booking.cancel')}
        </button>
      </div>
    </Panel>
  );
}

function SeatChoice({
  booking, tripId, selected, onSelect,
}) {
  return (
    <Loaded
      key={tripId}
      id={`agency-move-${booking.reference}-${tripId}`}
      load={() => api.getAgencyTrip(tripId, booking.reference)}
    >
      {({ trip }) => (
        <div className="grid min-w-0 gap-4">
          <SeatLegend staff current={tripId === booking.trip.id} />
          <div className="max-w-full overflow-x-auto p-1 max-sm:[&_.bus]:[--gap:0.25rem] max-sm:[&_.bus]:[--seat:2rem]">
            <SeatPicker
              staff
              current={tripId === booking.trip.id ? booking.seats : undefined}
              trip={trip}
              selected={selected}
              onToggle={(id) => {
                if (selected.includes(id)) onSelect(selected.filter((seat) => seat !== id));
                else onSelect([...selected, id].slice(-booking.seats.length));
              }}
            />
          </div>
        </div>
      )}
    </Loaded>
  );
}

function Move({ booking, onChange, admin }) {
  const { t, formatDateTime, seatMessage } = useI18n();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(() => localDate(booking.trip.departure));
  const [tripId, setTripId] = useState(booking.tripCancelled ? '' : booking.trip.id);
  const [seats, setSeats] = useState([]);
  const [override, setOverride] = useState(noOverride);
  const [reason, setReason] = useState('');
  const agencyId = booking.trip.agency.id;
  const trips = useLoad(
    open && date ? `agency-day-${agencyId}-${date}` : null,
    () => api.listAgencyTrips(date, agencyId),
  );
  const forced = tripId !== booking.trip.id || needsOverride(booking);
  // The booking's own trip can be chosen even after it has left, unless it was cancelled.
  const options = (trips.data ?? []).filter((trip) => (booking.tripCancelled
    ? isReplacementTrip(booking.trip, trip)
    : trip.id === booking.trip.id || isSimilarTrip(booking.trip, trip)));
  const moving = useChange(
    () => api.moveBooking(booking.reference, {
      tripId, seats, override, reason,
    }),
    (next) => {
      setSeats([]);
      setOpen(false);
      onChange(next);
    },
  );

  return (
    <Panel title={t('agency.move')} className="lg:col-span-2">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 p-5">
        {!open && (
          <button type="button" className="button button-quiet justify-self-start" onClick={() => setOpen(true)}>
            {t('agency.chooseNewSeats')}
          </button>
        )}
        {open && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label={t('trips.date')}
                type="date"
                value={date}
                onChange={(event) => {
                  setDate(event.target.value);
                  setTripId('');
                  setSeats([]);
                }}
              />
              <Field
                as="select"
                label={t('agency.trip')}
                value={tripId}
                onChange={(event) => {
                  setTripId(event.target.value);
                  setSeats([]);
                }}
              >
                <option value="">{t('agency.chooseTrip')}</option>
                {options.map((trip) => (
                  <option key={trip.id} value={trip.id}>{formatDateTime(trip.departure)}</option>
                ))}
              </Field>
            </div>
            {tripId && forced && (
              <Override phone={booking.contact.phone} value={override} onChange={setOverride} />
            )}
            {tripId && (
              <SeatChoice
                booking={booking}
                tripId={tripId}
                selected={seats}
                onSelect={setSeats}
              />
            )}
            <p role="status">{seats.length > 0 && seatMessage('seat.list', seats)}</p>
            {admin && !forced && (
              <Field
                label={t('agency.reason')}
                value={reason}
                error={moving.errors.reason}
                onChange={(event) => setReason(event.target.value)}
              />
            )}
            <Problem error={moving.error} />
            <button
              type="button"
              className="button justify-self-start"
              disabled={moving.busy || seats.length !== booking.seats.length}
              onClick={moving.run}
            >
              {t('agency.confirmMove')}
            </button>
          </>
        )}
      </div>
    </Panel>
  );
}

/** The ticket to print or download for a customer at the counter. */
function CounterTicket({ booking }) {
  const { t } = useI18n();
  const ticket = isTicket(booking);
  return (
    <Panel title={t(ticket ? 'ticket.title' : 'booking.dueTitle')} className="lg:col-span-2">
      <div className="flex flex-wrap items-center gap-6 p-5">
        <div className="rounded-2xl border border-line bg-white p-3">
          <BookingQr reference={booking.reference} size={132} />
        </div>
        <div className="grid min-w-0 flex-1 basis-60 gap-4">
          <p>{t(ticket ? 'ticket.qrText' : 'booking.qrText')}</p>
          <div className="flex flex-wrap gap-3 print:hidden">
            <button type="button" className="button" onClick={() => window.print()}>
              <Printer size={18} aria-hidden="true" />
              {t('agent.printTicket')}
            </button>
            <DownloadBooking booking={booking} className="button button-quiet" />
          </div>
        </div>
      </div>
    </Panel>
  );
}

function Details({
  booking, onChange, admin, Extra,
}) {
  const {
    t, formatMoney, formatDateTime, seatMessage,
  } = useI18n();
  const {
    trip, contact, status, payment, history,
  } = booking;
  const fields = [
    [t('booking.passenger'), contact.name],
    [t('account.phone'), contact.phone],
    [t('account.email'), contact.email || t('agency.none')],
    [t('agency.trip'), t('trip.route', { from: trip.from.name, to: trip.to.name })],
    [t('trip.departure'), formatDateTime(trip.departure)],
    [t('seat.label', { count: booking.seats.length }), seatMessage('seat.list', booking.seats)],
    [t('price.total'), formatMoney(booking.total)],
    [t('agency.source'), t(`agencySource.${booking.source}`)],
    ...(status === 'reserved'
      ? [[t('agency.deadline'), formatDateTime(booking.paymentDeadline)]] : []),
    ...(payment ? [
      [
        t('agency.receipt'),
        payment.reversed ? t('agency.reversedReceipt', { receipt: payment.receipt }) : payment.receipt,
      ],
      [t('ticket.payment'), t(`paymentMethod.${payment.method ?? booking.paymentMethod ?? 'cash'}`)],
    ] : []),
  ];
  return (
    <>
      {booking.refundDue && (
        <p className="mb-5 rounded-xl bg-accent-pale p-4 font-semibold">
          {t('agency.refundDue', { reference: booking.reference })}
        </p>
      )}
      {holdsSeats(status) && (booking.tripCancelled || booking.needsSeats) && (
        <p className="mb-5 rounded-xl bg-accent-pale p-4 font-semibold">
          {booking.tripCancelled
            ? t('agency.callAboutCancelled', { phone: contact.phone })
            : t('agency.giveNewSeats', { phone: contact.phone })}
        </p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Panel title={t('trip.summary')} action={<StatusTag status={status} />} className="lg:col-span-2">
          <dl className="grid gap-4 p-5 sm:grid-cols-2">
            {fields.map(([name, value]) => (
              <div key={name} className="min-w-0">
                <dt className="text-sm text-ink-soft">{name}</dt>
                <dd className="font-semibold break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        {!admin && holdsSeats(status) && !booking.tripCancelled && !booking.needsSeats && (
          <CounterTicket booking={booking} />
        )}
        {status === 'reserved' && !booking.tripCancelled && <Payment booking={booking} onChange={onChange} admin={admin} />}
        {Extra && <Extra booking={booking} onChange={onChange} />}
        {holdsSeats(status) && (
          <div className="contents print:hidden">
            <Cancel key={status} booking={booking} onChange={onChange} />
            <Move
              key={`${booking.trip.id}-${booking.tripCancelled}`}
              booking={booking}
              onChange={onChange}
              admin={admin}
            />
          </div>
        )}
        {history.length > 0 && (
          <Panel title={t('agency.changes')} className="lg:col-span-2 print:hidden">
            <ul className="divide-y divide-line">
              {history.map((entry) => (
                <li key={`${entry.at}-${entry.action}`} className="px-5 py-3">
                  <p className="font-medium">{t(`agencyAction.${entry.action}`)}</p>
                  <p className="text-sm text-ink-soft">
                    {formatDateTime(entry.at)}{' · '}{entry.by}
                    {entry.called && ` · ${t('agency.phoned')}`}
                    {entry.reason && ` · ${entry.reason}`}
                  </p>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </>
  );
}

/** Also used by admins, who pass their own extra actions. */
export function Reservation({ admin = false, Extra }) {
  const { t } = useI18n();
  const { reference } = useParams();
  const base = useStaffBase();
  return (
    <>
      <PageHeading title={t('booking.pageTitle', { reference })}>
        <Link className="button button-quiet" to={admin ? '/admin/bookings' : `${base}/reservations`}>
          {admin ? t('admin.allBookings') : t('agency.allReservations')}
        </Link>
      </PageHeading>
      <Loaded
        key={reference}
        id={`agency-booking-${reference}`}
        load={() => api.getAgencyBooking(reference)}
        live={bookingUpdates}
      >
        {(booking, result) => (
          <Details booking={booking} onChange={result.setData} admin={admin} Extra={Extra} />
        )}
      </Loaded>
    </>
  );
}
