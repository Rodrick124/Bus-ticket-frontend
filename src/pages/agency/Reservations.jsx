import { useState } from 'react';
import { api } from '../../api/index.js';
import { Field, Pagination } from '../../components/ui.jsx';
import { useI18n } from '../../state/language.jsx';
import {
  BookingRows, Loaded, PageHeading, Panel,
} from './shared.jsx';

const PAGE_SIZE = 10;

function List({ bookings }) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const wanted = query.trim().toLowerCase();
  const found = bookings
    .filter(({ reference, contact }) =>
      [reference, contact.name, contact.phone].some((text) => text.toLowerCase().includes(wanted)))
    .sort((a, b) => b.trip.departure.localeCompare(a.trip.departure));
  const pageCount = Math.ceil(found.length / PAGE_SIZE);
  const current = Math.max(1, Math.min(page, pageCount));
  return (
    <>
      <Field
        className="mb-5 max-w-md"
        type="search"
        label={t('agency.search')}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setPage(1);
        }}
      />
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
      <Loaded id="agency-bookings" load={api.listAgencyBookings}>
        {(bookings) => <List bookings={bookings} />}
      </Loaded>
    </>
  );
}
