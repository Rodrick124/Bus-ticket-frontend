import { useSearchParams } from 'react-router';
import { api } from '../../api/index.js';
import { Field, Pagination } from '../../components/ui.jsx';
import { isValidDate, localDate } from '../../domain/time.js';
import { useI18n } from '../../state/language.jsx';
import {
  DepartureRows, Loaded, PageHeading, Panel,
} from './shared.jsx';

const PAGE_SIZE = 10;

export function Departures() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const date = isValidDate(params.get('date')) ? params.get('date') : localDate();
  return (
    <>
      <PageHeading title={t('agency.departures')} />
      <Field
        className="mb-5 max-w-xs"
        type="date"
        label={t('trips.date')}
        value={date}
        onChange={(event) => setParams({ date: event.target.value }, { replace: true })}
      />
      <Loaded key={date} id={`agency-trips-${date}`} load={() => api.listAgencyTrips(date)}>
        {(trips) => {
          // Trips with passengers come first.
          const sorted = [...trips].sort((a, b) => Math.sign(b.booked) - Math.sign(a.booked));
          const pageCount = Math.ceil(sorted.length / PAGE_SIZE);
          const page = Math.max(1, Math.min(Math.trunc(Number(params.get('page'))) || 1, pageCount));
          return (
            <>
              <Panel title={t('count.trips', { count: trips.length })}>
                <DepartureRows
                  trips={sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
                  empty={t('agency.noDepartures')}
                />
              </Panel>
              {pageCount > 1 && (
                <Pagination
                  page={page}
                  pageCount={pageCount}
                  onChange={(number) => setParams({ date, page: number }, { replace: true })}
                />
              )}
            </>
          );
        }}
      </Loaded>
    </>
  );
}
