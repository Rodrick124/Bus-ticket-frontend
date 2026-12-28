import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import {
  ErrorAlert, Field, LoadError, Loading, StatusTag,
} from '../../components/ui.jsx';
import { useAction, useLoad, useTitle } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';

/**
 * Operator staff, ticket agents and administrators share these pages, each in their own dashboard.
 * Links stay in the dashboard the page is open in.
 */
export function useStaffBase() {
  const { pathname } = useLocation();
  return ['/agent', '/admin'].find((base) => pathname.startsWith(base)) ?? '/operator';
}

/** Run a change, and keep field errors apart from other errors. */
export function useChange(change, onDone) {
  const [errors, setErrors] = useState({});
  const action = useAction(async () => {
    setErrors({});
    try {
      onDone(await change());
    } catch (error) {
      if (error.code !== 'VALIDATION') throw error;
      setErrors(error.fields);
    }
  });
  return { ...action, errors };
}

export function Problem({ error }) {
  const { t } = useI18n();
  return error ? <ErrorAlert error={error} title={t('agency.changeFailed')} /> : null;
}

/**
 * `options` are [value, label] pairs.
 * @param {{ options: string[][], empty?: string, label: string, [prop: string]: unknown }} props
 */
export function Select({ options, empty, ...props }) {
  const { t } = useI18n();
  return (
    <Field as="select" {...props}>
      <option value="">{empty ?? t('agency.choose')}</option>
      {options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </Field>
  );
}

/** One driver, and a second one for long routes. Drivers out of service cannot be newly chosen. */
export function CrewFields({ drivers, value, error, onChange }) {
  const { t } = useI18n();
  return [t('agency.driver'), t('agency.secondDriver')].map((label, index) => (
    <Select
      key={label}
      label={label}
      error={index === 0 ? error : undefined}
      empty={index === 0 ? undefined : t('agency.none')}
      options={drivers.filter((driver) => driver.active || value.includes(driver.id))
        .map((driver) => [driver.id, driver.name])}
      value={value[index] ?? ''}
      onChange={(event) => {
        const next = [value[0] ?? '', value[1] ?? ''];
        next[index] = event.target.value;
        onChange(next);
      }}
    />
  ));
}

/** @param {{ title: string, children?: import('react').ReactNode }} props */
export function PageHeading({ title, children }) {
  useTitle(title);
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 print:mb-3">
      <h1 className="text-2xl">{title}</h1>
      {children}
    </div>
  );
}

/**
 * Load data for a page, and show it once it arrives. `title` says what failed to load, and `live`
 * which live updates load it again.
 * @param {{ id: string, load: () => Promise<any>, title?: string,
 *   live?: import('../../types/realtime.ts').LiveUpdates,
 *   children: (data: any, result: { reload: () => void, setData: (data: any) => void })
 *     => import('react').ReactNode }} props
 */
export function Loaded({
  id, load, title, live, children,
}) {
  const result = useLoad(id, load, { refresh: true, live });
  if (result.loading) return <Loading />;
  if (result.error) return <LoadError error={result.error} onRetry={result.reload} title={title} />;
  return children(result.data, result);
}

/**
 * @param {{ title: string, action?: import('react').ReactNode, className?: string, id?: string,
 *   children?: import('react').ReactNode }} props
 */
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

/** @param {{ bookings: any[], empty: string, base?: string }} props */
export function BookingRows({ bookings, empty, base: given }) {
  const { t, formatDateTime, seatMessage } = useI18n();
  const base = given ?? `${useStaffBase()}/reservations`;
  if (!bookings.length) return <p className="p-5 text-ink-soft">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {bookings.map(({
        reference, contact, trip, seats, status,
      }) => (
        <li key={reference} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
          <div className="min-w-0">
            <p className="font-semibold break-words">
              <Link className="link reference" to={`${base}/${reference}`}>
                {reference}
              </Link>
              {' '}{contact.name}
            </p>
            <p className="text-sm text-ink-soft">
              {base.startsWith('/admin') && `${trip.agency.name} · `}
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
  const base = useStaffBase();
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
              {trip.cancelled && <p className="text-sm font-semibold">{t('agency.tripCancelled')}</p>}
              <p className="text-sm text-ink-soft">
                {time}{' · '}{t(`tripClass.${trip.travelClass}`)}
                {' · '}{t('agency.seatsBooked', { count: trip.booked })}
              </p>
            </div>
            <Link
              className="button button-quiet min-h-10 py-1.5"
              to={`${base}/trips/${trip.id}`}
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
