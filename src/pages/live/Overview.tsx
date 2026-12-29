// The operator's start page: today's departures, the last 30 days, and what needs doing.
import {
  Armchair, Banknote, Bell, Bus, CalendarDays, Ticket, Undo2, Wallet,
} from 'lucide-react';
import { Suspense } from 'react';
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { StatCards } from '../../components/common/StatCards.tsx';
import { lazyPage } from '../../components/lazyPage.ts';
import { Loading } from '../../components/ui.jsx';
import { config } from '../../config.ts';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import { useI18n } from '../../state/language.tsx';
import type { OperatorOverview } from '../../types/operations.ts';
import { FindBooking } from '../agency/Overview.jsx';
import {
  BookingRows, Loaded, PageHeading, Panel,
} from '../agency/shared.jsx';
import { StaffTripRows } from './shared.tsx';

// In a file of its own because of the chart library.
const OverviewCharts = lazyPage(() => import('./OverviewCharts.tsx'), 'OverviewCharts');

function Content({ data }: { data: OperatorOverview }) {
  const { t, formatMoney, formatDateTime } = useI18n();
  const {
    today, next, latest, waiting, payouts, refundsDue,
  } = data;
  const alerts = [
    ...payouts.map(({ reference, amount }) => [
      reference, t('operatorOverview.payOut', { reference, amount: formatMoney(amount) }),
    ]),
    ...waiting.map(({ reference, paymentDeadline }) => [
      reference, t('agency.dueBy', { reference, date: formatDateTime(paymentDeadline) }),
    ]),
  ];
  return (
    <>
      <PageHeading title={t('agency.dashboard')}>
        <a className="button button-quiet" href="#attention">
          <Bell size={18} aria-hidden="true" />
          {t('agency.alerts', { count: alerts.length })}
        </a>
      </PageHeading>
      {data.suspended && (
        <p className="mb-5 rounded-xl bg-accent-pale p-4 font-semibold">{t('admin.youAreSuspended')}</p>
      )}
      {config.payOnline && !data.takesOnlinePayments && (
        <p className="mb-5 rounded-xl bg-accent-pale p-4">
          {t('operatorOverview.noAccount')}{' '}
          <Link className="link font-semibold" to="/operator/payment-accounts">{t('operatorOverview.addAccount')}</Link>
        </p>
      )}
      <p className="mb-3 text-ink-soft">{t('operatorOverview.period', { company: data.company })}</p>
      <StatCards
        stats={[
          {
            key: 'today', label: t('agency.departuresToday'), icon: CalendarDays,
            value: today.filter((trip) => trip.status !== 'cancelled').length,
          },
          {
            key: 'free', label: t('operatorOverview.freeToday'), value: data.freeToday, icon: Armchair,
          },
          {
            key: 'buses',
            label: t('operatorOverview.buses'),
            icon: Bus,
            value: (
              <Link className="link" to="/operator/fleet">
                {t('operatorOverview.busCount', { active: data.buses.inService, total: data.buses.total })}
              </Link>
            ),
          },
          {
            key: 'seats', label: t('sales.seats'), value: data.seatsSold, icon: Ticket,
          },
          {
            key: 'net', label: t('operatorOverview.net'), value: formatMoney(data.net), icon: Banknote,
          },
          {
            key: 'refunds', label: t('operatorOverview.refundsDue'), value: formatMoney(refundsDue.amount), icon: Undo2,
          },
          {
            key: 'commission', label: t('operatorOverview.commission'), icon: Wallet,
            value: <Link className="link" to="/operator/commission">{formatMoney(data.commissionDue)}</Link>,
          },
        ]}
      />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Panel
          title={t('agency.departuresToday')}
          action={<Link className="link" to="/operator/trips">{t('operatorOverview.allDepartures')}</Link>}
        >
          <StaffTripRows trips={today} empty={t('agency.noDepartures')} />
        </Panel>
        <Panel title={t('agency.attention')} id="attention">
          {alerts.length === 0
            ? <p className="p-5 text-ink-soft">{t('agency.nothingToDo')}</p>
            : (
              <ul className="divide-y divide-line">
                {alerts.map(([reference, text]) => (
                  <li key={text} className="px-5 py-3">
                    <Link className="link" to={`/operator/reservations/${reference}`}>{text}</Link>
                  </li>
                ))}
              </ul>
            )}
        </Panel>
        <Panel title={t('agency.nextDepartures')}>
          <StaffTripRows trips={next.slice(0, 5)} empty={t('agency.noDepartures')} />
        </Panel>
        <Panel
          title={t('operatorOverview.latest')}
          action={<Link className="link" to="/operator/reservations">{t('agency.allReservations')}</Link>}
        >
          <BookingRows bookings={latest} empty={t('agency.noReservations')} />
        </Panel>
        <Panel title={t('agency.findBooking')}>
          <FindBooking />
        </Panel>
      </div>
      <Suspense fallback={<Loading />}><OverviewCharts /></Suspense>
    </>
  );
}

export function OperatorDashboard() {
  return (
    <Loaded id="operator-overview" load={api.getOperatorOverview} live={bookingUpdates}>
      {(data: OperatorOverview) => <Content data={data} />}
    </Loaded>
  );
}
