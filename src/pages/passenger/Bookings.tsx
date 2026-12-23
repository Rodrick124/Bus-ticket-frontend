import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../../api/index.js';
import { EmptyState } from '../../components/common/EmptyState.tsx';
import { BookingTag, PaymentTag } from '../../components/common/Tag.tsx';
import { Field, Pagination } from '../../components/ui.jsx';
import { filterBookings, type BookingFilters } from '../../domain/booking.ts';
import { myBookingUpdates } from '../../domain/liveUpdates.ts';
import { useMediaQuery } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import type { Booking } from '../../types/domain.ts';
import { Loaded, PageHeading, Select } from '../agency/shared.jsx';
import { SearchLink } from './Trips.tsx';

const PAGE_SIZE = 8;
const states = ['reserved', 'confirmed', 'completed', 'cancelled', 'expired'];
const paymentStates = ['due', 'paid', 'refundDue', 'refunded', 'none'];
const sorts = ['travelLatest', 'travelSoonest', 'booked', 'amountHigh', 'amountLow'];

const names = ['query', 'state', 'payment', 'from', 'to', 'sort'] as const;

function ViewLink({ reference, className }: { reference: string; className: string }) {
  const { t } = useI18n();
  return (
    <Link
      className={className}
      to={`/bookings/${reference}`}
      aria-label={t('account.viewLabel', { reference })}
    >
      {t('account.view')}
    </Link>
  );
}

function BookingTable({ bookings }: { bookings: Booking[] }) {
  const { t, formatMoney, formatDateTime } = useI18n();
  const heading = 'px-4 py-3 text-left text-sm font-medium text-ink-soft';
  return (
    <div className="card overflow-x-auto">
      <table className="w-full">
        <caption className="sr-only">{t('common.myBookings')}</caption>
        <thead className="border-b border-line">
          <tr>
            <th scope="col" className={heading}>{t('passenger.reference')}</th>
            <th scope="col" className={heading}>{t('passenger.route')}</th>
            <th scope="col" className={heading}>{t('passenger.travelDate')}</th>
            <th scope="col" className={`${heading} text-right`}>{t('passenger.amount')}</th>
            <th scope="col" className={heading}>{t('ticket.payment')}</th>
            <th scope="col" className={heading}>{t('passenger.booking')}</th>
            <th scope="col" className={heading}><span className="sr-only">{t('account.view')}</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {bookings.map((booking) => {
            const { reference, trip, total } = booking;
            return (
              <tr key={reference}>
                <th scope="row" className="reference px-4 py-3 text-left font-semibold whitespace-nowrap">
                  {reference}
                </th>
                <td className="px-4 py-3">
                  {t('trip.route', { from: trip.from.name, to: trip.to.name })}
                  <span className="block text-sm text-ink-soft">{trip.agency.name}</span>
                </td>
                <td className="px-4 py-3">{formatDateTime(trip.departure)}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">
                  {formatMoney(total)}
                </td>
                <td className="px-4 py-3"><PaymentTag booking={booking} /></td>
                <td className="px-4 py-3"><BookingTag booking={booking} /></td>
                <td className="px-4 py-3">
                  <ViewLink reference={reference} className="link whitespace-nowrap" />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function BookingCards({ bookings }: { bookings: Booking[] }) {
  const { t, formatMoney, formatDateTime } = useI18n();
  return (
    <ul className="grid gap-3">
      {bookings.map((booking) => {
        const { reference, trip, total } = booking;
        const facts: [string, ReactNode][] = [
          [t('passenger.travelDate'), formatDateTime(trip.departure)],
          [t('passenger.amount'), formatMoney(total)],
          [t('ticket.payment'), <PaymentTag key="payment" booking={booking} />],
          [t('passenger.booking'), <BookingTag key="booking" booking={booking} />],
        ];
        return (
          <li key={reference} className="card p-5">
            <p className="reference text-sm font-semibold">{reference}</p>
            <h2 className="mt-1 text-lg">
              {t('trip.route', { from: trip.from.name, to: trip.to.name })}
            </h2>
            <p className="text-sm text-ink-soft">{trip.agency.name}</p>
            <dl className="my-4 grid gap-3 min-[26rem]:grid-cols-2">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-ink-soft">{label}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            <ViewLink reference={reference} className="button button-quiet min-h-11 w-full py-2" />
          </li>
        );
      })}
    </ul>
  );
}

function History({ bookings }: { bookings: Booking[] }) {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const isWide = useMediaQuery('(min-width: 80rem)');
  // The address holds the filters, so they survive a reload and going back from a booking.
  const filters = Object.fromEntries(
    names.map((name) => [name, params.get(name) ?? '']),
  ) as unknown as BookingFilters;

  function change(name: string, value: string) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(name, value);
      else next.delete(name);
      if (name !== 'page') next.delete('page');
      return next;
    }, { replace: true });
  }
  const bind = (name: keyof BookingFilters) => ({
    name,
    value: filters[name],
    onChange: (event: { target: { value: string } }) => change(name, event.target.value),
  });

  const found = filterBookings(bookings, filters);
  const pageCount = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.max(1, Math.min(Math.trunc(Number(params.get('page'))) || 1, pageCount));
  const shown = found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const isFiltered = names.some((name) => name !== 'sort' && filters[name]);

  return (
    <>
      <search className="card mb-5 grid items-end gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
        <Field
          type="search"
          label={t('passenger.find')}
          hint={t('passenger.findHint')}
          className="sm:col-span-2 lg:col-span-1"
          {...bind('query')}
        />
        <Select
          label={t('passenger.bookingStatus')}
          empty={t('agency.allStatuses')}
          options={states.map((code) => [code, t(`bookingState.${code}`)])}
          {...bind('state')}
        />
        <Select
          label={t('passenger.paymentStatus')}
          empty={t('agency.allStatuses')}
          options={paymentStates.map((code) => [code, t(`paymentState.${code}`)])}
          {...bind('payment')}
        />
        <Field type="date" label={t('passenger.fromDate')} max={filters.to || undefined} {...bind('from')} />
        <Field type="date" label={t('passenger.toDate')} min={filters.from || undefined} {...bind('to')} />
        <Field as="select" label={t('trips.sortBy')} {...bind('sort')} value={filters.sort || sorts[0]}>
          {sorts.map((code) => (
            <option key={code} value={code}>{t(`bookingSort.${code}`)}</option>
          ))}
        </Field>
      </search>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-ink-soft">
          {t('passenger.found', { count: found.length })}
        </p>
        {isFiltered && (
          <button
            type="button"
            className="link min-h-9"
            onClick={() => setParams({}, { replace: true })}
          >
            {t('passenger.clearFilters')}
          </button>
        )}
      </div>
      {!found.length && (
        <EmptyState title={t('passenger.noMatch')}><p>{t('passenger.noMatchText')}</p></EmptyState>
      )}
      {found.length > 0 && (isWide
        ? <BookingTable bookings={shown} />
        : <BookingCards bookings={shown} />)}
      {pageCount > 1 && (
        <Pagination
          page={page}
          pageCount={pageCount}
          onChange={(next: number) => change('page', next > 1 ? String(next) : '')}
        />
      )}
    </>
  );
}

export function Bookings() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('common.myBookings')}><SearchLink /></PageHeading>
      <Loaded id="bookings" live={myBookingUpdates} load={api.listBookings!} title={t('account.bookingsFailed')}>
        {(data) => (
          (data as Booking[]).length
            ? <History bookings={data as Booking[]} />
            : (
              <EmptyState title={t('passenger.noBookings')}>
                <p>{t('account.findTrip')}</p>
              </EmptyState>
            )
        )}
      </Loaded>
    </>
  );
}
