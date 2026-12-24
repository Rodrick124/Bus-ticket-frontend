// The ticket agent's start page: their station, today's sales and the next departures.
import {
  Banknote, MapPin, PlusCircle, ScanLine, Smartphone, Ticket, Undo2, Users, Wallet,
} from 'lucide-react';
import { Link } from 'react-router';
import { api } from '../../api/index.js';
import { StatCards } from '../../components/common/StatCards.tsx';
import { config } from '../../config.ts';
import { bookingUpdates } from '../../domain/liveUpdates.ts';
import { formatTime, localDate } from '../../domain/time.ts';
import { useI18n } from '../../state/language.tsx';
import type { MyAgent, SalesDay } from '../../types/agent.ts';
import type { StaffTrip } from '../../types/operations.ts';
import { FindBooking } from '../agency/Overview.jsx';
import {
  DepartureRows, Loaded, PageHeading, Panel,
} from '../agency/shared.jsx';
import { StaffTripRows } from '../live/shared.tsx';

function StationCard({ me }: { me: MyAgent }) {
  const { t } = useI18n();
  const { station } = me;
  return (
    <section className="card mb-6 flex flex-wrap items-center gap-4 p-5" aria-labelledby="agent-station">
      <span className="grid size-12 flex-none place-items-center rounded-full bg-brand-pale text-brand-deep">
        <MapPin size={22} strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 basis-56">
        <h2 id="agent-station" className="text-sm font-normal text-ink-soft">{t('agent.yourStation')}</h2>
        <p className="text-lg font-semibold break-words">{station ? station.name : t('agent.noStation')}</p>
        <p className="text-sm text-ink-soft">
          {station ? `${station.code} · ${station.city} · ${me.operatorName}` : me.operatorName}
        </p>
      </div>
      {me.employeeId && (
        <p className="text-sm text-ink-soft">
          {t('agents.employeeId')}
          <span className="block text-base font-semibold text-ink">{me.employeeId}</span>
        </p>
      )}
    </section>
  );
}

export function SalesCards({ sales }: { sales: SalesDay }) {
  const { t, formatMoney } = useI18n();
  return (
    <StatCards
      stats={[
        {
          key: 'bookings', label: t('sales.bookings'), value: sales.bookings, icon: Ticket,
        },
        {
          key: 'seats', label: t('sales.seats'), value: sales.seats, icon: Users,
        },
        {
          key: 'cash', label: t('sales.cash'), value: formatMoney(sales.cash), icon: Banknote,
        },
        {
          key: 'digital', label: t('sales.digital'), value: formatMoney(sales.digital), icon: Smartphone,
        },
        // Only once there is some, so the four figures stay in one row on most days.
        ...(sales.refunds ? [
          {
            key: 'refunds', label: t('sales.refunds'), value: formatMoney(sales.refunds), icon: Undo2,
          },
          {
            key: 'inHand', label: t('sales.inHand'), value: formatMoney(sales.cash - sales.refunds), icon: Wallet,
          },
        ] : []),
      ]}
    />
  );
}

/** Departures that have not left. The demo has its own list, and says if the agency is suspended. */
async function loadDepartures(today: string) {
  if (!config.live) {
    const { agency, nextDepartures } = await api.getAgencyOverview!();
    return { suspended: Boolean(agency.suspended), departures: nextDepartures };
  }
  const now = new Date().toISOString();
  const trips = await api.listDepartures(today);
  return {
    suspended: false,
    departures: trips.filter((trip) => trip.status !== 'cancelled' && trip.expected > now),
  };
}

export function AgentOverview() {
  const { t, formatMoney } = useI18n();
  const today = localDate();
  return (
    <Loaded
      id="agent-overview"
      live={bookingUpdates}
      load={async () => {
        const [me, sales, day] = await Promise.all([
          api.getMyAgent!(), api.getAgentSales!(today), loadDepartures(today),
        ]);
        return { me, sales, ...day };
      }}
    >
      {({
        me, sales, suspended, departures,
      }: { me: MyAgent; sales: SalesDay; suspended: boolean; departures: unknown[] }) => (
        <>
          <PageHeading title={t('agent.dashboard')}>
            <div className="flex flex-wrap gap-3">
              <Link className="button" to="/agent/check">
                <ScanLine size={18} aria-hidden="true" />
                {t('ticketCheck.title')}
              </Link>
              <Link className="button button-quiet" to="/agent/new-booking">
                <PlusCircle size={18} aria-hidden="true" />
                {t('agency.newBooking')}
              </Link>
            </div>
          </PageHeading>
          {suspended && (
            <p className="mb-5 rounded-xl bg-accent-pale p-4 font-semibold">{t('admin.youAreSuspended')}</p>
          )}
          <StationCard me={me} />
          <h2 className="mb-3 text-lg">{t('agent.today')}</h2>
          <SalesCards sales={sales} />
          <div className="grid items-start gap-6 xl:grid-cols-2">
            <Panel title={t('agency.nextDepartures')}>
              {config.live
                ? <StaffTripRows trips={departures as StaffTrip[]} empty={t('tripAdmin.noneLeft')} />
                : <DepartureRows trips={departures} empty={t('agency.noDepartures')} />}
            </Panel>
            <Panel
              title={t('sales.latest')}
              action={<Link className="link" to="/agent/sales">{t('sales.all')}</Link>}
            >
              {sales.transactions.length === 0
                ? <p className="p-5 text-ink-soft">{t('sales.none')}</p>
                : (
                  <ul className="divide-y divide-line">
                    {sales.transactions.slice(0, 5).map((sale) => (
                      <li key={sale.receipt} className="flex flex-wrap justify-between gap-3 px-5 py-3">
                        <p className="min-w-0">
                          <Link className="link reference" to={`/agent/reservations/${sale.reference}`}>
                            {sale.reference}
                          </Link>
                          {' '}{sale.passenger}
                          <span className="block text-sm text-ink-soft">
                            {formatTime(sale.at)}{' · '}{t(`paymentMethod.${sale.method}`)}
                          </span>
                        </p>
                        <p className="font-semibold tabular-nums">{formatMoney(sale.amount)}</p>
                      </li>
                    ))}
                  </ul>
                )}
            </Panel>
            <Panel title={t('agency.findBooking')}>
              <FindBooking />
            </Panel>
          </div>
        </>
      )}
    </Loaded>
  );
}
