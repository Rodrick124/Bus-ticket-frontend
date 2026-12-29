// The charts on the operator's overview. The reports page has the details.
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { Bars, Columns } from '../../components/charts.tsx';
import { toUtc } from '../../domain/time.ts';
import { useI18n } from '../../state/language.tsx';
import type { OperatorCharts } from '../../types/operations.ts';
import { Loaded, Panel } from '../agency/shared.jsx';

export function OverviewCharts() {
  const { t, formatMoney, formatShortDay } = useI18n();
  return (
    <section className="mt-6" aria-labelledby="overview-charts">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="overview-charts" className="text-lg">{t('operatorCharts.title')}</h2>
        <Link className="link text-sm font-semibold" to="/operator/analytics">{t('platformCharts.all')}</Link>
      </div>
      <Loaded id="operator-charts" load={api.getOperatorCharts} title={t('platformCharts.loadFailed')}>
        {({ days, routes, buses }: OperatorCharts) => {
          const byDay = {
            rows: days,
            labelOf: ({ start }: { start: string }) => formatShortDay(toUtc(start)),
            periodHeading: t('reportPeriod.day'),
          };
          return (
            <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-2">
              <Panel title={t('operatorCharts.revenue')}>
                <Columns
                  {...byDay}
                  title={t('operatorCharts.revenue')}
                  series={[['gross', t('reports.gross')]]}
                  format={formatMoney}
                />
              </Panel>
              <Panel title={t('platformCharts.bookings')}>
                <Columns
                  {...byDay}
                  title={t('platformCharts.bookings')}
                  series={[['bookings', t('reports.bookings')]]}
                  format={String}
                />
              </Panel>
              <Panel title={t('platformCharts.routes')}>
                <Bars
                  empty={t('analytics.noSeats')}
                  items={routes.map(({ from, to, seats }) => [
                    t('trip.route', { from, to }), seats, t('count.seats', { count: seats }),
                  ])}
                />
              </Panel>
              <Panel title={t('operatorCharts.buses')}>
                {/* Of a full bus, not of the fullest one. */}
                <Bars
                  empty={t('operatorCharts.noTrips')}
                  max={100}
                  items={buses.map((bus) => [
                    `${bus.name} · ${bus.plate}`, bus.rate,
                    t('operatorCharts.busSeats', { rate: bus.rate, booked: bus.booked, total: bus.sellable }),
                  ])}
                />
              </Panel>
            </div>
          );
        }}
      </Loaded>
    </section>
  );
}
