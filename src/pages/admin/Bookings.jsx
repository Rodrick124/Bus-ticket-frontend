import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../../api/index.js';
import { Field, Pagination } from '../../components/ui.jsx';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import { useI18n } from '../../state/language.tsx';
import {
  BookingRows, Loaded, PageHeading, Panel, Select,
} from '../agency/shared.jsx';

const PAGE_SIZE = 10;

const views = {
  refunds: ['admin.refundsDue', (booking) => booking.refundDue],
  expired: ['admin.lateToHandle', (booking) => booking.status === 'expired' && !booking.lateHandled],
};

function List({ bookings, agencies }) {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [agencyId, setAgencyId] = useState('');
  const [page, setPage] = useState(1);
  const view = Object.hasOwn(views, params.get('show')) ? params.get('show') : '';
  const wanted = query.trim().toLowerCase();
  const found = bookings
    .filter((booking) => !view || views[view][1](booking))
    .filter((booking) => !agencyId || booking.trip.agency.id === agencyId)
    .filter(({ reference, contact }) =>
      [reference, contact.name, contact.phone].some((text) => text.toLowerCase().includes(wanted)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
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
          className="w-full sm:w-60"
          label={t('admin.show')}
          empty={t('admin.everything')}
          options={Object.entries(views).map(([id, [label]]) => [id, t(label)])}
          value={view}
          onChange={(event) => {
            setParams(event.target.value ? { show: event.target.value } : {}, { replace: true });
            setPage(1);
          }}
        />
        <Select
          className="w-full sm:w-52"
          label={t('trip.agency')}
          empty={t('admin.allAgencies')}
          options={agencies.map(({ id, name }) => [id, name])}
          value={agencyId}
          onChange={(event) => {
            setAgencyId(event.target.value);
            setPage(1);
          }}
        />
      </div>
      <Panel title={t('agency.matches', { count: found.length })}>
        <BookingRows
          base="/admin/bookings"
          bookings={found.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)}
          empty={t('agency.noReservations')}
        />
      </Panel>
      {pageCount > 1 && <Pagination page={current} pageCount={pageCount} onChange={setPage} />}
    </>
  );
}

export function AdminBookings() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('admin.bookings')} />
      <Loaded id="admin-bookings" live={bookingUpdates} load={api.listAllBookings}>
        {(data) => <List {...data} />}
      </Loaded>
    </>
  );
}
