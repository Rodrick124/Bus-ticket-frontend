import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { api } from '../../api/index.js';
import { SeatLegend, SeatPicker } from '../../components/SeatPicker.jsx';
import { ErrorAlert, Field, PriceSummary } from '../../components/ui.jsx';
import { config } from '../../config.ts';
import { hasDeparted, priceFor } from '../../domain/booking.ts';
import { tripUpdates } from '../../domain/liveUpdates.ts';
import { addDays, isValidDate, localDate } from '../../domain/time.ts';
import { useAction, useLoad } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import {
  Loaded, PageHeading, Panel, useStaffBase,
} from './shared.jsx';

const emptyForm = {
  name: '', phone: '', email: '', method: '', receipt: '',
};

/** How a customer at the counter can pay. Empty: they pay later. */
export const COUNTER_METHODS = ['cash', 'mtn', 'orange'];

function Customer({ trip, seats }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const base = useStaffBase();
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState({});
  const booking = useAction(async () => {
    const {
      receipt, method, ...contact
    } = form;
    try {
      const made = await api.createCounterBooking({
        tripId: trip.id, seats, contact, method, receipt: method ? receipt : '',
      });
      navigate(`${base}/reservations/${made.reference}`);
    } catch (error) {
      if (error.code !== 'VALIDATION') throw error;
      setErrors(error.fields);
    }
  });
  const bind = (name) => ({
    name,
    value: form[name],
    error: errors[name],
    onChange: (event) => {
      setForm({ ...form, [name]: event.target.value });
      setErrors({ ...errors, [name]: undefined });
    },
  });
  const price = priceFor(trip.seatPrice, seats.length, trip.feeRate);
  return (
    <Panel title={t('agency.customer')}>
      <form
        noValidate
        className="grid gap-4 p-5"
        onSubmit={(event) => {
          event.preventDefault();
          booking.run();
        }}
      >
        <Field label={t('account.name')} autoComplete="off" {...bind('name')} />
        <Field label={t('account.phone')} type="tel" autoComplete="off" {...bind('phone')} />
        <Field label={t('agency.emailOptional')} type="email" autoComplete="off" {...bind('email')} />
        <Field as="select" label={t('agent.payment')} {...bind('method')}>
          <option value="">{t('agent.payLater')}</option>
          {COUNTER_METHODS.map((method) => (
            <option key={method} value={method}>{t(`paymentMethod.${method}`)}</option>
          ))}
        </Field>
        {form.method && (
          <Field
            label={t(form.method === 'cash' ? 'agency.receipt' : 'agent.transaction')}
            autoComplete="off"
            {...bind('receipt')}
          />
        )}
        <PriceSummary
          seatCount={seats.length}
          subtotal={price.subtotal}
          fee={price.fee}
          total={price.total}
        />
        {booking.error && <ErrorAlert error={booking.error} title={t('agency.changeFailed')} />}
        <button type="submit" className="button" disabled={booking.busy || !seats.length}>
          {t('agency.createBooking')}
        </button>
      </form>
    </Panel>
  );
}

export function NewBooking() {
  const { t, formatDateTime, seatMessage } = useI18n();
  const [params] = useSearchParams();
  const requested = params.get('trip') ?? '';
  const [date, setDate] = useState(() => {
    // A trip's ID includes its date.
    const day = requested.split('-')[2] ?? '';
    const found = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`;
    return isValidDate(found) ? found : addDays(localDate(), 1);
  });
  const [tripId, setTripId] = useState(requested);
  const [seats, setSeats] = useState([]);
  const trips = useLoad(date ? `agency-day-${date}` : null, () => api.listAgencyTrips(date));

  function choose(id) {
    setTripId(id);
    setSeats([]);
  }

  return (
    <>
      <PageHeading title={t('agency.newBooking')} />
      <div className="mb-5 grid max-w-2xl gap-4 sm:grid-cols-2">
        <Field
          label={t('trips.date')}
          type="date"
          min={localDate()}
          value={date}
          onChange={(event) => {
            setDate(event.target.value);
            choose('');
          }}
        />
        <Field
          as="select"
          label={t('agency.trip')}
          value={tripId}
          onChange={(event) => choose(event.target.value)}
        >
          <option value="">{t('agency.chooseTrip')}</option>
          {(trips.data ?? []).filter((trip) => !trip.cancelled && !hasDeparted(trip)).map((trip) => (
            <option key={trip.id} value={trip.id}>
              {`${formatDateTime(trip.departure)} · ${t('trip.route', { from: trip.from.name, to: trip.to.name })}`}
            </option>
          ))}
        </Field>
      </div>
      {tripId && (
        <Loaded
          key={tripId}
          id={`agency-sell-${tripId}`}
          load={() => api.getAgencyTrip(tripId)}
          live={tripUpdates(tripId)}
        >
          {({ trip }) => (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
              <Panel title={t('seat.choose', { count: 2 })}>
                <div className="grid grid-cols-[minmax(0,1fr)] gap-4 p-5">
                  <SeatLegend staff />
                  <div className="max-w-full overflow-x-auto p-1 max-sm:[&_.bus]:[--gap:0.25rem] max-sm:[&_.bus]:[--seat:2rem]">
                    <SeatPicker
                      staff
                      trip={trip}
                      selected={seats}
                      onToggle={(id) => setSeats((current) => {
                        if (current.includes(id)) return current.filter((seat) => seat !== id);
                        return current.length < config.maxPassengers ? [...current, id] : current;
                      })}
                    />
                  </div>
                  <p role="status">{seats.length > 0 && seatMessage('seat.list', seats)}</p>
                </div>
              </Panel>
              <Customer trip={trip} seats={seats} />
            </div>
          )}
        </Loaded>
      )}
    </>
  );
}
