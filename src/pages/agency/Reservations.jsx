import { useState } from 'react';
import { api } from '../../api/index.js';
import { Field, Pagination } from '../../components/ui.jsx';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import { useI18n } from '../../state/language.tsx';
import {
  BookingRows, Loaded, PageHeading, Panel, Select,
} from './shared.jsx';

const PAGE_SIZE = 10;

function List({ bookings }) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const wanted = query.trim().toLowerCase();
  const now = new Date().toISOString();
  const matches = bookings
    .filter((booking) => !status || booking.status === status)
    .filter(({ reference, contact }) =>
      [reference, contact.name, contact.phone].some((text) => text.toLowerCase().includes(wanted)))
    .sort((a, b) => a.trip.departure.localeCompare(b.trip.departure));
  // Upcoming trips come first, soonest at the top. Then past trips, latest at the top.
  const found = [
    ...matches.filter((booking) => booking.trip.departure > now),
    ...matches.filter((booking) => booking.trip.departure <= now).reverse(),
  ];
  const pageCount = Math.ceil(found.length / PAGE_SIZE);
  const current = Math.max(1, Math.min(page, pageCount));
  return (
    <>
      <div className="mb-5 flex flex-wrap items-end gap-4">
        <Field
          className="w-full max-w-md"
          type="search"
          label={t('agency.search')}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
        />
        <Select
          className="w-full sm:w-56"
          label={t('agency.filterStatus')}
          empty={t('agency.allStatuses')}
          options={['reserved', 'paid', 'cancelled', 'expired'].map((id) => [id, t(`status.${id}`)])}
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setPage(1);
          }}
        />
      </div>
      <Panel title={t('agency.matches', { count: found.length })}>
        <BookingRows
          bookings={found.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)}
          empty={t('agency.noReservations')}
        />
      </Panel>
      {pageCount > 1 && <Pagination page={current} pageCount={pageCount} onChange={setPage} />}
    </>
  );
}

export function Reservations() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('agency.reservations')} />
      <Loaded id="agency-bookings" live={bookingUpdates} load={api.listAgencyBookings}>
        {(bookings) => <List bookings={bookings} />}
      </Loaded>
    </>
  );
}
