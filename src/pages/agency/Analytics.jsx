import { Download } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api/index.js';
import { Bars, Columns } from '../../components/charts.tsx';
import { analyse, periods } from '../../domain/analytics.ts';
import { saveFile, toCsv } from '../../services/download.ts';
import { useI18n } from '../../state/language.tsx';
import { Loaded, PageHeading, Panel } from './shared.jsx';

/** `byAgency` adds a ranking of agencies, for admins. */
export function Report({ bookings, byAgency = false }) {
  const {
    t, formatMoney, formatShortDay, formatMonth,
  } = useI18n();
  const [unit, setUnit] = useState('day');
  const {
    rows, totals, routes, times, agencies,
  } = analyse(bookings, unit);
  const labelOf = ({ start }) => {
    const noon = `${start}T12:00:00Z`;
    return unit === 'month' ? formatMonth(noon) : formatShortDay(noon);
  };
  const seats = (count) => t('count.seats', { count });
  const tiles = [
    [t('analytics.paid'), formatMoney(totals.paid)],
    [t('analytics.due'), formatMoney(totals.due)],
    [t('analytics.cancelled'), totals.cancelled],
    [t('analytics.expired'), totals.expired],
  ];
  const chart = { rows, labelOf, periodHeading: t(`analyticsPeriod.${unit}`) };

  // Plain numbers and dates, so spreadsheets can add them up and sort them.
  function download() {
    const headings = [
      t('analytics.periodStart'), t('analytics.paidXaf'), t('analytics.dueXaf'),
      t('analytics.cancelled'), t('analytics.expired'),
    ];
    const lines = rows.map((row) => [row.start, row.paid, row.due, row.cancelled, row.expired]);
    saveFile(toCsv([headings, ...lines]), `transpohub-${unit}-${rows.at(-1).start}.csv`);
  }
  return (
    <>
      <fieldset className="mb-2 flex flex-wrap gap-2">
        <legend className="mb-1.5 text-sm font-medium">{t('analytics.groupBy')}</legend>
        {Object.keys(periods).map((id) => (
          <button
            key={id}
            type="button"
            className={`button ${id === unit ? '' : 'button-quiet'}`}
            aria-pressed={id === unit}
            onClick={() => setUnit(id)}
          >
            {t(`analyticsUnit.${id}`)}
          </button>
        ))}
      </fieldset>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm text-ink-soft">
          {t('analytics.range', { from: labelOf(rows[0]), to: labelOf(rows.at(-1)) })}
        </p>
        <button type="button" className="button button-quiet" onClick={download}>
          <Download size={18} aria-hidden="true" />
          {t('analytics.download')}
        </button>
      </div>
      <dl className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(([label, value]) => (
          <div key={label} className="card p-4">
            <dt className="text-sm text-ink-soft">{label}</dt>
            <dd className="text-xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-2">
        <Panel title={t('analytics.fares')} className="xl:col-span-2">
          <Columns
            {...chart}
            title={t('analytics.fares')}
            series={[['paid', t('analytics.paid')], ['due', t('analytics.due')]]}
            format={formatMoney}
          />
        </Panel>
        <Panel title={t('analytics.routes')}>
          <Bars
            empty={t('analytics.noSeats')}
            items={routes.map(([key, count]) => {
              const [from, to] = key.split('|');
              return [t('trip.route', { from, to }), count, seats(count)];
            })}
          />
        </Panel>
        <Panel title={t('analytics.times')}>
          <Bars
            empty={t('analytics.noSeats')}
            items={times.map(([time, count]) => [time, count, seats(count)])}
          />
        </Panel>
        {byAgency && (
          <Panel title={t('analytics.agencies')} className="xl:col-span-2">
            <Bars
              empty={t('analytics.noSeats')}
              items={agencies.map(([name, count]) => [name, count, seats(count)])}
            />
          </Panel>
        )}
        <Panel title={t('analytics.lost')} className="xl:col-span-2">
          <Columns
            {...chart}
            title={t('analytics.lost')}
            series={[['cancelled', t('analytics.cancelled')], ['expired', t('analytics.expired')]]}
            format={String}
          />
        </Panel>
      </div>
    </>
  );
}

export function Analytics() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('analytics.title')} />
      <Loaded id="agency-analytics" load={api.listAgencyBookings}>
        {(bookings) => <Report bookings={bookings} />}
      </Loaded>
    </>
  );
}
