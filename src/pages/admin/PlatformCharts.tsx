// The charts on the administrators' overview, about every company. The reports page has the details.
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { Bars, Columns } from '../../components/charts.tsx';
import { toUtc } from '../../domain/time.ts';
import { useI18n } from '../../state/language.tsx';
import type { PlatformCharts as Charts } from '../../types/operations.ts';
import { Loaded, Panel } from '../agency/shared.jsx';

export function PlatformCharts() {
  const {
    t, formatMoney, formatMonth, formatShortDay,
  } = useI18n();
  return (
    <section className="mb-6" aria-labelledby="platform-charts">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="platform-charts" className="text-lg">{t('platformCharts.title')}</h2>
        <Link className="link text-sm font-semibold" to="/admin/analytics">{t('platformCharts.all')}</Link>
      </div>
      <Loaded id="platform-charts" load={api.getPlatformCharts} title={t('platformCharts.loadFailed')}>
        {({
          months, days, routes, companies, methods,
        }: Charts) => (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-2">
            <Panel title={t('platformCharts.revenue')}>
              <Columns
                title={t('platformCharts.revenue')}
                rows={months}
                series={[['gross', t('reports.gross')]]}
                labelOf={({ start }) => formatMonth(toUtc(start))}
                format={formatMoney}
                periodHeading={t('reportPeriod.month')}
              />
            </Panel>
            <Panel title={t('platformCharts.bookings')}>
              <Columns
                title={t('platformCharts.bookings')}
                rows={days}
                series={[['bookings', t('reports.bookings')]]}
                labelOf={({ start }) => formatShortDay(toUtc(start))}
                format={String}
                periodHeading={t('reportPeriod.day')}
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
            <Panel title={t('platformCharts.companies')}>
              <Bars
                empty={t('reports.noPayments')}
                items={companies.filter(({ net }) => net > 0)
                  .map(({ name, net }) => [name, net, formatMoney(net)])}
              />
            </Panel>
            <Panel title={t('platformCharts.methods')} className="xl:col-span-2">
              <Bars
                empty={t('reports.noPayments')}
                items={methods.filter(({ gross }) => gross > 0).map(({ method, gross }) => [
                  t(`paymentMethod.${method}`), gross, formatMoney(gross),
                ])}
              />
            </Panel>
          </div>
        )}
      </Loaded>
    </section>
  );
}
