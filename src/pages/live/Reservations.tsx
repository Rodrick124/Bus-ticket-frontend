// Finding bookings. The backend searches and sends one page at a time.
import { Search } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../../api/index.js';
import { Field, Pagination } from '../../components/ui.jsx';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import { useI18n } from '../../state/language.tsx';
import {
  RESERVATION_FILTERS, type ReservationPage, type ReservationSearch,
} from '../../types/operations.ts';
import {
  BookingRows, Loaded, PageHeading, Panel, Select,
} from '../agency/shared.jsx';
import { CompanySelect } from './CompanySelect.tsx';
import { useBookingsPath, useIsAdmin, type Change } from './shared.tsx';

function readSearch(params: URLSearchParams): ReservationSearch {
  const pick = <T extends string>(name: string, allowed: readonly T[]) =>
    allowed.find((value) => value === params.get(name)) ?? '';
  return {
    query: params.get('query') ?? '',
    status: pick('status', RESERVATION_FILTERS),
    when: pick('when', ['upcoming', 'past']),
    company: params.get('company') ?? '',
    page: Math.max(1, Math.trunc(Number(params.get('page'))) || 1),
  };
}

export function StaffReservations() {
  const { t } = useI18n();
  const isAdmin = useIsAdmin();
  const base = useBookingsPath();
  const [params, setParams] = useSearchParams();
  const search = readSearch(params);
  const [query, setQuery] = useState(search.query);
  // Any change but another page starts from the first page again.
  const change = (next: Partial<ReservationSearch>) => setParams(
    Object.entries({ ...search, page: 1, ...next })
      .filter(([name, value]) => value && !(name === 'page' && value === 1))
      .map(([name, value]): [string, string] => [name, String(value)]),
    { replace: true },
  );
  return (
    <>
      <PageHeading title={t(isAdmin ? 'admin.bookings' : 'agency.reservations')} />
      <div className={`mb-5 grid items-end gap-4 ${isAdmin ? 'sm:grid-cols-2' : 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]'}`}>
        <form
          role="search"
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            change({ query: query.trim() });
          }}
        >
          <Field
            className="min-w-0 flex-1"
            type="search"
            label={t('agency.search')}
            value={query}
            onChange={(event: Change) => setQuery(event.target.value)}
          />
          <button type="submit" className="button" aria-label={t('agency.find')}>
            <Search size={18} aria-hidden="true" />
          </button>
        </form>
        {isAdmin && (
          <CompanySelect value={search.company} onChange={(company) => change({ company })} />
        )}
        <Select
          label={t('agency.filterStatus')}
          empty={t('agency.allStatuses')}
          options={RESERVATION_FILTERS.map((id) => [id, t(`reservationFilter.${id}`)])}
          value={search.status}
          onChange={(event: Change) => change({ status: event.target.value as ReservationSearch['status'] })}
        />
        <Select
          label={t('reservations.when')}
          empty={t('reservations.newest')}
          options={[
            ['upcoming', t('reservations.upcoming')],
            ['past', t('reservations.past')],
          ]}
          value={search.when}
          onChange={(event: Change) => change({ when: event.target.value as ReservationSearch['when'] })}
        />
      </div>
      <Loaded
        key={params.toString()}
        id={`reservations-${params}`}
        load={() => api.findReservations(search)}
        live={bookingUpdates}
      >
        {({ bookings, total, pageCount }: ReservationPage) => (
          <>
            <Panel title={t('agency.matches', { count: total })}>
              <BookingRows base={base} bookings={bookings} empty={t('agency.noReservations')} />
            </Panel>
            {pageCount > 1 && (
              <Pagination
                page={Math.min(search.page, pageCount)}
                pageCount={pageCount}
                onChange={(page: number) => change({ page })}
              />
            )}
          </>
        )}
      </Loaded>
    </>
  );
}
