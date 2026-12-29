// Reports: money received and returned, routes, payment methods and cancellations. Operators see
// their own company, and administrators every company or one of them.
import { Download } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { Bars, Columns } from '../../components/charts.tsx';
import { StatCards } from '../../components/common/StatCards.tsx';
import { toUtc } from '../../domain/time.ts';
import { saveFile, toCsv } from '../../services/download.ts';
import { useI18n } from '../../state/language.tsx';
import type { OperatorReport, ReportUnit } from '../../types/operations.ts';
import {
  Loaded, PageHeading, Panel, useStaffBase,
} from '../agency/shared.jsx';
import { CompanySelect } from './CompanySelect.tsx';
import { TripStatusTag, useIsAdmin } from './shared.tsx';

const UNITS: ReportUnit[] = ['day', 'week', 'month'];

function Companies({ companies, to }: {
  companies: NonNullable<OperatorReport['companies']>; to: string;
}) {
  const { t, formatMoney } = useI18n();

  function download() {
    const headings = [
      t('trip.agency'), t('reports.grossXaf'), t('reports.refundsXaf'), t('reports.netXaf'),
      t('reports.bookings'), t('sales.seatCount'), t('analytics.cancelled'), t('reports.fullPercent'),
    ];
    const lines = companies.map((row) => [
      row.name, row.gross, row.refunds, row.net, row.bookings, row.seats, row.cancelled, row.occupancy,
    ]);
    saveFile(toCsv([headings, ...lines]), `transpohub-companies-${to}.csv`);
  }

  return (
    <Panel
      title={t('reports.companies')}
      className="xl:col-span-2"
      action={companies.length > 0 && (
        <button type="button" className="button button-quiet min-h-10 py-1.5" onClick={download}>
          <Download size={18} aria-hidden="true" />
          {t('reports.companiesDownload')}
        </button>
      )}
    >
      {companies.length === 0 && <p className="p-5 text-ink-soft">{t('reports.noCompanies')}</p>}
      <ul className="divide-y divide-line">
        {companies.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3">
            <div className="min-w-0">
              <Link className="link font-semibold break-words" to={`/admin/operators/${row.id}`}>{row.name}</Link>
              <p className="text-sm text-ink-soft">
                {t('count.seats', { count: row.seats })}
                {' · '}{t('reports.cancelledCount', { count: row.cancelled })}
                {' · '}{t('reports.full', { rate: row.occupancy })}
              </p>
            </div>
            <p className="font-semibold tabular-nums">{formatMoney(row.net)}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** The departures that sold the most seats, and how full every departure was together. */
function TripSalesPanel({ report }: { report: OperatorReport }) {
  const { t, formatMoney, formatDateTime } = useI18n();
  const base = useStaffBase();
  const { trips, occupancy, companies } = report;
  // The backend sends local times as text: "2026-12-28 07:30".
  const time = (departure: string) => {
    const [day = '', clock = ''] = departure.split(' ');
    return formatDateTime(toUtc(day, clock));
  };

  function download() {
    const headings = [
      t('trip.departure'), t('scheduleAdmin.route'), ...(companies ? [t('trip.agency')] : []),
      t('tripReport.status'), t('sales.seatCount'), t('tripReport.sellable'), t('reports.fullPercent'),
      t('tripReport.faresXaf'),
    ];
    const lines = trips.map((trip) => [
      trip.departure, trip.name, ...(companies ? [trip.company] : []),
      trip.status ? t(`tripStatus.${trip.status}`) : '', trip.seats, trip.sellable ?? '',
      trip.occupancy ?? '', trip.fares,
    ]);
    saveFile(toCsv([headings, ...lines]), `transpohub-trips-${report.to}.csv`);
  }

  return (
    <Panel
      title={t('tripReport.title')}
      className="xl:col-span-2"
      action={trips.length > 0 && (
        <button type="button" className="button button-quiet min-h-10 py-1.5" onClick={download}>
          <Download size={18} aria-hidden="true" />
          {t('tripReport.download')}
        </button>
      )}
    >
      {occupancy && occupancy.trips + occupancy.cancelled > 0 && (
        <p className="border-b border-line px-5 py-3">
          {t('tripReport.all', { count: occupancy.trips })}
          {occupancy.sellable > 0 && ` · ${t('reports.full', { rate: occupancy.rate })} (${t('tripAdmin.seatsSold', { booked: occupancy.booked, total: occupancy.sellable })})`}
          {occupancy.cancelled > 0 && ` · ${t('tripReport.cancelled', { count: occupancy.cancelled })}`}
        </p>
      )}
      {trips.length === 0 && <p className="p-5 text-ink-soft">{t('tripReport.none')}</p>}
      <ul className="divide-y divide-line">
        {trips.map((trip) => (
          <li key={trip.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2">
                <Link className="link font-semibold break-words" to={`${base}/trips/${trip.id}`}>{trip.name}</Link>
                {trip.status && <TripStatusTag status={trip.status} />}
              </p>
              <p className="text-sm text-ink-soft">
                {[
                  time(trip.departure),
                  companies && trip.company,
                  t('count.seats', { count: trip.seats }),
                  trip.occupancy !== null && t('reports.full', { rate: trip.occupancy }),
                ].filter(Boolean).join(' · ')}
              </p>
            </div>
            <p className="font-semibold tabular-nums">{formatMoney(trip.fares)}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** What each person did at the counter. */
function AgentsPanel({ agents, to }: { agents: NonNullable<OperatorReport['agents']>; to: string }) {
  const { t, formatMoney, formatDateTime } = useI18n();
  const nameOf = (name: string) => name || t('agentReport.unknown');

  function download() {
    const headings = [
      t('agentReport.name'), t('agents.station'), t('reports.bookings'), t('sales.seatCount'),
      t('agentReport.collectedXaf'), t('agentReport.refundedXaf'), t('agentReport.checked'),
      t('agentReport.lastActive'),
    ];
    const lines = agents.map((row) => [
      nameOf(row.name), row.station, row.bookings, row.seats, row.collected, row.refunded,
      row.checked, row.lastActiveAt ? formatDateTime(row.lastActiveAt) : '',
    ]);
    saveFile(toCsv([headings, ...lines]), `transpohub-agents-${to}.csv`);
  }

  return (
    <Panel
      title={t('agentReport.title')}
      className="xl:col-span-2"
      action={agents.length > 0 && (
        <button type="button" className="button button-quiet min-h-10 py-1.5" onClick={download}>
          <Download size={18} aria-hidden="true" />
          {t('agentReport.download')}
        </button>
      )}
    >
      {agents.length === 0 && <p className="p-5 text-ink-soft">{t('agentReport.none')}</p>}
      <ul className="divide-y divide-line">
        {agents.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-3">
            <div className="min-w-0">
              <p className="font-semibold break-words">{nameOf(row.name)}</p>
              <p className="text-sm text-ink-soft">
                {[
                  row.station,
                  t('agentReport.bookings', { count: row.bookings }),
                  t('count.seats', { count: row.seats }),
                  t('agentReport.tickets', { count: row.checked }),
                ].filter(Boolean).join(' · ')}
              </p>
              <p className="text-sm text-ink-soft">
                {row.lastActiveAt
                  ? t('agentReport.lastActiveAt', { date: formatDateTime(row.lastActiveAt) })
                  : t('agentReport.inactive')}
              </p>
            </div>
            <div className="sm:text-right">
              <p className="font-semibold tabular-nums">
                {t('agentReport.collected', { amount: formatMoney(row.collected) })}
              </p>
              {row.refunded > 0 && (
                <p className="text-sm text-ink-soft tabular-nums">
                  {t('agentReport.refunded', { amount: formatMoney(row.refunded) })}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Report({ report, unit }: { report: OperatorReport; unit: ReportUnit }) {
  const {
    t, formatMoney, formatShortDay, formatMonth,
  } = useI18n();
  const {
    rows, totals, routes, methods, cancellations, companies,
  } = report;
  const day = (date: string) => formatShortDay(toUtc(date));
  const chart = {
    rows,
    labelOf: ({ start }: { start: string }) =>
      (unit === 'month' ? formatMonth(toUtc(start)) : day(start)),
    periodHeading: t(`reportPeriod.${unit}`),
  };

  // Plain numbers and dates, so spreadsheets can add them up and sort them.
  function download() {
    const headings = [
      t('analytics.periodStart'), t('reports.grossXaf'), t('reports.refundsXaf'), t('reports.netXaf'),
      t('reports.payments'), t('reports.bookings'), t('sales.seatCount'), t('analytics.cancelled'),
      t('analytics.expired'),
    ];
    const lines = rows.map((row) => [
      row.start, row.gross, row.refunds, row.net, row.payments, row.bookings, row.seats,
      row.cancelled, row.expired,
    ]);
    saveFile(toCsv([headings, ...lines]), `transpohub-report-${unit}-${report.to}.csv`);
  }

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm text-ink-soft">
          {t('reports.range', { from: day(report.from), to: day(report.to) })}
        </p>
        <button type="button" className="button button-quiet" onClick={download}>
          <Download size={18} aria-hidden="true" />
          {t('analytics.download')}
        </button>
      </div>
      <StatCards
        stats={[
          { key: 'net', label: t('reports.net'), value: formatMoney(totals.net) },
          { key: 'gross', label: t('reports.gross'), value: formatMoney(totals.gross) },
          { key: 'refunds', label: t('reports.refunds'), value: formatMoney(totals.refunds) },
          {
            key: 'cancelled',
            label: t('analytics.cancelled'),
            value: t('reports.cancelled', { number: cancellations.cancelled, rate: cancellations.rate }),
          },
        ]}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-2">
        <Panel title={t('reports.money')} className="xl:col-span-2">
          <Columns
            {...chart}
            title={t('reports.money')}
            series={[['gross', t('reports.gross')]]}
            format={formatMoney}
          />
        </Panel>
        <Panel title={t('analytics.routes')}>
          <Bars
            empty={t('analytics.noSeats')}
            items={routes.map(({ from, to, seats }) => [
              t('trip.route', { from, to }), seats, t('count.seats', { count: seats }),
            ])}
          />
        </Panel>
        <Panel title={t('reports.methods')}>
          <Bars
            empty={t('reports.noPayments')}
            items={methods.filter(({ gross }) => gross > 0).map(({ method, gross }) => [
              t(`paymentMethod.${method}`), gross, formatMoney(gross),
            ])}
          />
        </Panel>
        <TripSalesPanel report={report} />
        {report.agents && <AgentsPanel agents={report.agents} to={report.to} />}
        {companies && <Companies companies={companies} to={report.to} />}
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

export function OperatorAnalytics() {
  const { t } = useI18n();
  const isAdmin = useIsAdmin();
  const [unit, setUnit] = useState<ReportUnit>('day');
  const [company, setCompany] = useState('');
  return (
    <>
      <PageHeading title={t('analytics.title')} />
      <fieldset className="mb-4 flex flex-wrap gap-2">
        <legend className="mb-1.5 text-sm font-medium">{t('analytics.groupBy')}</legend>
        {UNITS.map((id) => (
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
      {isAdmin && (
        <div className="mb-4 max-w-sm"><CompanySelect value={company} onChange={setCompany} /></div>
      )}
      <Loaded
        key={`${unit}-${company}`}
        id={`report-${unit}-${company}`}
        load={() => api.getOperatorReport(unit, company)}
      >
        {(report: OperatorReport) => <Report report={report} unit={unit} />}
      </Loaded>
    </>
  );
}
