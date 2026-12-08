import {
  Bell, CalendarDays, CircleX, Clock, Ticket,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../../api/index.js';
import { Field } from '../../components/ui.jsx';
import { useI18n } from '../../state/language.jsx';
import { useSession } from '../../state/session.jsx';
import {
  BookingRows, DepartureRows, Loaded, PageHeading, Panel,
} from './shared.jsx';

const statCards = [
  ['departuresToday', 'agency.departuresToday', CalendarDays],
  ['reservations', 'agency.activeReservations', Ticket],
  ['awaitingPayment', 'agency.awaitingPayment', Clock],
  ['cancelled', 'agency.cancelledBookings', CircleX],
];

function FindBooking() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [reference, setReference] = useState('');
  return (
    <form
      className="grid gap-4 p-5"
      onSubmit={(event) => {
        event.preventDefault();
        const wanted = reference.trim().toUpperCase();
        if (wanted) navigate(`/agency/reservations/${encodeURIComponent(wanted)}`);
      }}
    >
      <Field
        label={t('booking.reference')}
        value={reference}
        autoComplete="off"
        onChange={(event) => setReference(event.target.value)}
      />
      <button type="submit" className="button">{t('agency.find')}</button>
    </form>
  );
}

function History({ bookings }) {
  const { t } = useI18n();
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('departure');
  const shown = bookings
    .filter((booking) => !status || booking.status === status)
    .sort((a, b) => (sort === 'created'
      ? b.createdAt.localeCompare(a.createdAt)
      : b.trip.departure.localeCompare(a.trip.departure)))
    .slice(0, 5);
  const select = 'min-h-10 rounded-lg border border-control bg-white px-2 text-sm';
  return (
    <Panel
      title={t('agency.history')}
      action={(
        <div className="flex flex-wrap gap-2">
          <select
            className={select}
            aria-label={t('agency.filterStatus')}
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">{t('agency.allStatuses')}</option>
            {['reserved', 'paid', 'cancelled', 'expired'].map((id) => (
              <option key={id} value={id}>{t(`status.${id}`)}</option>
            ))}
          </select>
          <select
            className={select}
            aria-label={t('trips.sortBy')}
            value={sort}
            onChange={(event) => setSort(event.target.value)}
          >
            <option value="departure">{t('agency.byTravelDate')}</option>
            <option value="created">{t('agency.byBookingDate')}</option>
          </select>
        </div>
      )}
    >
      <BookingRows bookings={shown} empty={t('agency.noReservations')} />
      <p className="border-t border-line px-5 py-3">
        <Link className="link" to="/agency/reservations">{t('agency.allReservations')}</Link>
      </p>
    </Panel>
  );
}

export function Overview() {
  const { t, formatDateTime } = useI18n();
  const { user } = useSession();
  return (
    <Loaded
      id="agency-overview"
      load={async () => {
        const [overview, bookings] = await Promise.all([
          api.getAgencyOverview(), api.listAgencyBookings(),
        ]);
        return { ...overview, bookings };
      }}
    >
      {({
        agency, stats, nextDepartures, dueSoon, refunds, needSeats, awaitingChoice, bookings,
      }) => {
        const alerts = [
          ...awaitingChoice.map((item) => [item.reference, t('agency.choiceDue', { reference: item.reference })]),
          ...needSeats.map((item) => [item.reference, t('agency.seatsDue', { reference: item.reference })]),
          ...dueSoon.map((item) => [item.reference, t('agency.dueBy', {
            reference: item.reference, date: formatDateTime(item.paymentDeadline),
          })]),
          ...refunds.map((item) => [item.reference, t('agency.refundDue', { reference: item.reference })]),
        ];
        return (
          <>
            <PageHeading title={t('agency.dashboard')}>
              <a className="button button-quiet" href="#attention">
                <Bell size={18} aria-hidden="true" />
                {t('agency.alerts', { count: alerts.length })}
              </a>
            </PageHeading>
            {agency.suspended && (
            <p className="mb-5 rounded-xl bg-accent-pale p-4 font-semibold">{t('admin.youAreSuspended')}</p>
          )}
          <ul className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {statCards.map(([key, label, Icon]) => (
                <li key={key} className="card flex items-center gap-3 p-4">
                  <span className="grid size-11 flex-none place-items-center rounded-xl bg-canvas">
                    <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 text-sm text-ink-soft">{t(label)}</span>
                  <span className="text-xl font-semibold tabular-nums">{stats[key]}</span>
                </li>
              ))}
            </ul>
            <div className="grid items-start gap-6 xl:grid-cols-2">
              <Panel title={t('agency.nextDepartures')}>
                <DepartureRows trips={nextDepartures} empty={t('agency.noDepartures')} />
              </Panel>
              <History bookings={bookings} />
              <Panel title={t('agency.findBooking')}>
                <FindBooking />
              </Panel>
              <Panel title={t('agency.attention')} id="attention">
                {alerts.length === 0 && <p className="p-5 text-ink-soft">{t('agency.nothingToDo')}</p>}
                <ul className="divide-y divide-line">
                  {alerts.map(([reference, text]) => (
                    <li key={text} className="px-5 py-3">
                      <Link className="link" to={`/agency/reservations/${reference}`}>{text}</Link>
                    </li>
                  ))}
                </ul>
              </Panel>
              <Panel title={t('agency.account')}>
                <dl className="grid gap-3 p-5">
                  {[
                    [t('trip.agency'), agency.name],
                    [t('account.name'), user.name],
                    [t('account.email'), user.email],
                  ].map(([name, value]) => (
                    <div key={name}>
                      <dt className="text-sm text-ink-soft">{name}</dt>
                      <dd className="font-medium break-words">{value}</dd>
                    </div>
                  ))}
                </dl>
                <p className="flex flex-wrap gap-x-5 border-t border-line px-5 py-3">
                  <Link className="link" to="/agency/account">{t('agency.editProfile')}</Link>
                  <Link className="link" to="/forgot-password">{t('auth.resetPassword')}</Link>
                </p>
              </Panel>
              <Panel title={t('agency.needHelp')}>
                <p className="p-5">
                  <Link className="button button-quiet" to="/help">{t('booking.getHelp')}</Link>
                </p>
              </Panel>
            </div>
          </>
        );
      }}
    </Loaded>
  );
}
