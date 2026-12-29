// Selling seats to a customer at the counter, paid in cash now or later.
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { api } from '../../api/index.js';
import { SeatLegend, SeatPicker, SeatPrices } from '../../components/SeatPicker.jsx';
import {
  ErrorAlert, Field, LoadError, PriceSummary,
} from '../../components/ui.jsx';
import { config } from '../../config.ts';
import { priceOfSeats } from '../../domain/booking.ts';
import { tripUpdates } from '../../domain/liveUpdates.ts';
import { formatTime, isValidDate, localDate } from '../../domain/time.ts';
import { customerErrors, idErrors } from '../../domain/validation.ts';
import { useLoad } from '../../hooks.js';
import { languages } from '../../i18n/translate.js';
import { useI18n } from '../../state/language.tsx';
import type { Trip } from '../../types/domain.ts';
import type { CounterTrip, StaffTrip, TripStop } from '../../types/operations.ts';
import {
  Loaded, PageHeading, Panel, useChange, useStaffBase,
} from '../agency/shared.jsx';
import type { Change } from './shared.tsx';

function Customer({ trip, seats }: { trip: Trip; seats: string[] }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const base = useStaffBase();
  const [contact, setContact] = useState({ name: '', phone: '', email: '' });
  const [names, setNames] = useState<Record<string, string>>({});
  const [ids, setIds] = useState<Record<string, string>>({});
  const [payment, setPayment] = useState('cash');
  const [language, setLanguage] = useState<'fr' | 'en'>('fr');
  const [checked, setChecked] = useState<Record<string, string>>({});
  const selling = useChange(
    () => api.sellAtCounter({
      trip, seats, names, ids, contact, paid: payment === 'cash', language,
    }, crypto.randomUUID()),
    ({ reference }: { reference: string }) => navigate(`${base}/reservations/${reference}`),
  );
  const errors = { ...selling.errors as Record<string, string>, ...checked };
  const price = priceOfSeats(trip, seats);
  const bind = (name: keyof typeof contact) => ({
    name,
    value: contact[name],
    error: errors[name],
    autoComplete: 'off',
    onChange: (event: Change) => {
      setContact({ ...contact, [name]: event.target.value });
      setChecked({ ...checked, [name]: '' });
    },
  });
  return (
    <Panel title={t('agency.customer')}>
      <form
        noValidate
        className="grid gap-4 p-5"
        onSubmit={(event) => {
          event.preventDefault();
          const problems = { ...customerErrors(contact), ...idErrors(seats, ids) };
          setChecked(problems);
          if (!Object.values(problems).some(Boolean)) selling.run();
        }}
      >
        <Field label={t('account.name')} {...bind('name')} />
        <Field label={t('account.phone')} type="tel" {...bind('phone')} />
        <Field label={t('agency.emailOptional')} type="email" {...bind('email')} />
        <Field
          as="select"
          label={t('counterSale.language')}
          value={language}
          onChange={(event: Change) => setLanguage(event.target.value as 'fr' | 'en')}
        >
          {Object.entries(languages).map(([id, { name }]) => (
            <option key={id} value={id} lang={id}>{name}</option>
          ))}
        </Field>
        {seats.length > 1 && (
          <fieldset className="grid gap-3">
            <legend className="mb-1.5 font-medium">{t('counterSale.names')}</legend>
            <p className="text-sm text-ink-soft">{t('counterSale.namesHint')}</p>
            {seats.map((seat) => (
              <Field
                key={seat}
                label={t('counterSale.nameOf', { seat })}
                autoComplete="off"
                value={names[seat] ?? ''}
                error={errors[`passenger-${seat}`]}
                onChange={(event: Change) => setNames({ ...names, [seat]: event.target.value })}
              />
            ))}
          </fieldset>
        )}
        {seats.length > 0 && (
          <fieldset className="grid gap-3">
            <legend className="mb-1.5 font-medium">{t('passengerId.title')}</legend>
            {seats.map((seat) => (
              <Field
                key={seat}
                label={t('passengerId.seat', { seat })}
                autoComplete="off"
                maxLength={30}
                value={ids[seat] ?? ''}
                error={errors[`id-${seat}`]}
                onChange={(event: Change) => {
                  setIds({ ...ids, [seat]: event.target.value });
                  setChecked({ ...checked, [`id-${seat}`]: '' });
                }}
              />
            ))}
          </fieldset>
        )}
        <Field
          as="select"
          label={t('agent.payment')}
          hint={payment === 'cash' ? undefined : t('counterSale.laterHint')}
          value={payment}
          onChange={(event: Change) => setPayment(event.target.value)}
        >
          <option value="cash">{t('counterSale.cashNow')}</option>
          <option value="later">{t('agent.payLater')}</option>
        </Field>
        <PriceSummary
          seatCount={seats.length}
          subtotal={price.subtotal}
          fee={price.fee}
          total={price.total}
        />
        {selling.error && <ErrorAlert error={selling.error} title={t('agency.changeFailed')} />}
        <button type="submit" className="button" disabled={selling.busy || !seats.length}>
          {t(payment === 'cash' ? 'counterSale.sell' : 'agency.createBooking')}
        </button>
      </form>
    </Panel>
  );
}

function Seats({ trip }: { trip: Trip }) {
  const { t, seatMessage } = useI18n();
  const [chosen, setChosen] = useState<string[]>([]);
  // Someone else may take a seat meanwhile.
  const free = new Set(trip.seats?.filter((seat) => seat.status === 'free').map((seat) => seat.id));
  const seats = chosen.filter((id) => free.has(id));
  if (!trip.onSale) return <p className="rounded-xl bg-accent-pale p-4 font-semibold">{t('apiError.BOOKING_CLOSED')}</p>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <Panel title={t('seat.choose', { count: 2 })}>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 p-5">
          <SeatLegend staff />
          <SeatPrices trip={trip} />
          <div className="max-w-full overflow-x-auto p-1 max-sm:[&_.bus]:[--gap:0.25rem] max-sm:[&_.bus]:[--seat:2rem]">
            <SeatPicker
              staff
              trip={trip}
              selected={seats}
              onToggle={(id: string) => setChosen(() => {
                if (seats.includes(id)) return seats.filter((seat) => seat !== id);
                return seats.length < config.maxPassengers ? [...seats, id] : seats;
              })}
            />
          </div>
          <p role="status">
            {chosen.length > seats.length && `${t('counterSale.seatGone')} `}
            {seats.length > 0 && seatMessage('seat.list', seats)}
          </p>
        </div>
      </Panel>
      <Customer trip={trip} seats={seats} />
    </div>
  );
}

const cityChoices = (stops: TripStop[]) =>
  stops.map(({ city }) => <option key={city.id} value={city.id}>{city.name}</option>);

function StopChoice({ stops, from, to, onChange }: {
  stops: TripStop[]; from: string; to: string; onChange: (from: string, to: string) => void;
}) {
  const { t } = useI18n();
  const start = Math.max(0, stops.findIndex((stop) => stop.city.id === from && stop.boarding));
  const after = (index: number) => stops.slice(index + 1).filter((stop) => stop.dropping);
  return (
    <div className="mb-5 grid max-w-2xl gap-4 sm:grid-cols-2">
      <Field
        as="select"
        label={t('tripDetails.boarding')}
        value={from}
        onChange={(event: Change) => {
          const index = stops.findIndex((stop) => stop.city.id === event.target.value && stop.boarding);
          const ends = after(index);
          onChange(event.target.value, ends.some((stop) => stop.city.id === to) ? to : ends.at(-1)!.city.id);
        }}
      >
        {cityChoices(stops.filter((stop, index) => stop.boarding && after(index).length > 0))}
      </Field>
      <Field
        as="select"
        label={t('tripDetails.dropping')}
        value={to}
        onChange={(event: Change) => onChange(from, event.target.value)}
      >
        {cityChoices(after(start))}
      </Field>
    </div>
  );
}

export function CounterBooking() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const asked = params.get('date');
  const date = isValidDate(asked) ? asked : localDate();
  const tripId = params.get('trip') ?? '';
  const part = { from: params.get('from') ?? '', to: params.get('to') ?? '' };
  // Kept while another part of the trip loads, so the choice stays on screen.
  const [known, setKnown] = useState<{ id: string; from: string; to: string; stops: TripStop[] } | null>(null);
  const trips = useLoad(`counter-day-${date}`, () => api.listDepartures(date)) as {
    data?: StaffTrip[]; loading: boolean; error?: { code?: string }; reload: () => void;
  };
  const open = (trips.data ?? []).filter((trip) => trip.status === 'scheduled' || trip.status === 'delayed');
  const set = (next: Record<string, string>) => setParams(
    Object.fromEntries(Object.entries(next).filter(([, value]) => value)), { replace: true },
  );
  const partKey = `${tripId}-${part.from}-${part.to}`;
  const stops = known?.id === tripId ? known : null;
  return (
    <>
      <PageHeading title={t('agency.newBooking')} />
      <div className="mb-5 grid max-w-2xl gap-4 sm:grid-cols-2">
        <Field
          label={t('trips.date')}
          type="date"
          min={localDate()}
          value={date}
          onChange={(event: Change) => set({ date: event.target.value })}
        />
        <Field
          as="select"
          label={t('agency.trip')}
          value={tripId}
          onChange={(event: Change) => set({ date, trip: event.target.value })}
        >
          <option value="">{t('agency.chooseTrip')}</option>
          {tripId && !open.some((trip) => trip.id === tripId) && (
            <option value={tripId}>{t('counterSale.thisTrip')}</option>
          )}
          {open.map((trip) => (
            <option key={trip.id} value={trip.id}>{`${formatTime(trip.departure)} · ${trip.name}`}</option>
          ))}
        </Field>
      </div>
      {trips.error && <LoadError error={trips.error} onRetry={trips.reload} />}
      {trips.data && open.length === 0 && !tripId && <p className="text-ink-soft">{t('agency.noDepartures')}</p>}
      {stops && stops.stops.length > 2 && (
        <StopChoice
          stops={stops.stops}
          from={part.from || stops.from}
          to={part.to || stops.to}
          onChange={(from, to) => set({ date, trip: tripId, from, to })}
        />
      )}
      {tripId && (
        <Loaded
          key={partKey}
          id={`counter-${partKey}`}
          load={async () => {
            const data = await api.getCounterTrip(tripId, part.from && part.to ? part : {});
            setKnown({
              id: tripId, from: data.trip.from.id, to: data.trip.to.id, stops: data.stops,
            });
            return data;
          }}
          live={tripUpdates(tripId)}
        >
          {({ trip }: CounterTrip) => <Seats trip={trip} />}
        </Loaded>
      )}
    </>
  );
}
