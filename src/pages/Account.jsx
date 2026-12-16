import { BadgeCheck, Clock, Search } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useSearchParams } from 'react-router';
import { api } from '../api/index.js';
import { TripTimeline } from '../components/TripCard.jsx';
import {
  ErrorAlert, Field, LoadError, Loading, StatusTag,
} from '../components/ui.jsx';
import { config } from '../config.ts';
import { can, PERMISSIONS } from '../constants/permissions.ts';
import { groupBookings, isOverdue } from '../domain/booking.ts';
import { nameError, onlyErrors, phoneError } from '../domain/validation.ts';
import { useAction, useLoad, useTitle } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import { useSession } from '../state/session.tsx';

const tabs = [
  ['/bookings', 'account.bookings'],
  ['/payments', 'account.payments'],
  ['/profile', 'account.profile'],
  ['/apply-operator', 'account.operatorTab', PERMISSIONS.OPERATORS_APPLY],
];

export function AccountLayout() {
  const { t } = useI18n();
  const { user } = useSession();
  const shown = tabs.filter(([, , permission]) => !permission || can(user, permission));
  return (
    <div className="wrap max-w-[64rem] py-6 lg:py-10">
      <nav aria-label={t('account.nav')} className="mb-8 flex flex-wrap gap-x-6 border-b border-line">
        {shown.map(([to, label]) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `-mb-px border-b-2 py-3 font-medium ${isActive ? 'border-brand text-brand-deep' : 'border-transparent text-ink-soft hover:text-ink'}`}
          >
            {t(label)}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}

function BookingCard({ booking }) {
  const {
    t, rich, formatMoney, formatDateTime, seatMessage,
  } = useI18n();
  const { trip, seats, status, reference, paymentDeadline } = booking;
  return (
    <li className="card grid overflow-hidden md:grid-cols-[1fr_15rem]">
      <div className="min-w-0 p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg">
              {t('trip.route', { from: trip.from.name, to: trip.to.name })}
            </h2>
            <p className="text-sm text-ink-soft">
              {trip.agency.name}, {t(`tripClass.${trip.travelClass}`)}
            </p>
          </div>
          <StatusTag status={status} />
        </div>
        <TripTimeline trip={trip} />
      </div>
      <div className="flex flex-col gap-4 border-t border-line bg-canvas p-5 sm:p-6 md:border-t-0 md:border-l">
        <div>
          <p className="text-xl font-semibold tracking-tight tabular-nums">
            {formatMoney(booking.total)}
          </p>
          <p className="text-sm text-ink-soft">{seatMessage('seat.list', seats)}</p>
          <p className="text-sm text-ink-soft">
            {rich('account.reference', { reference }, {
              ref: (text) => <span className="reference font-medium text-ink">{text}</span>,
            })}
          </p>
        </div>
        {booking.tripCancelled && (status === 'reserved' || status === 'paid') && (
          <p className="text-sm font-semibold">{t('account.tripCancelled')}</p>
        )}
        {status === 'reserved' && !booking.tripCancelled && (
          <p className="flex gap-2 text-sm font-semibold">
            <Clock size={16} className="mt-0.5 flex-none" aria-hidden="true" />
            {!paymentDeadline && t('account.payAtCounter')}
            {paymentDeadline && (isOverdue(booking)
              ? t('account.deadlinePassed')
              : t('account.payBy', { date: formatDateTime(paymentDeadline) }))}
          </p>
        )}
        <Link
          className="button button-quiet mt-auto w-full"
          to={`/bookings/${reference}`}
          aria-label={t('account.viewLabel', { reference })}
        >
          {t('account.view')}
        </Link>
      </div>
    </li>
  );
}

const groupTitles = {
  upcoming: 'account.upcoming',
  past: 'account.past',
  cancelled: 'account.cancelled',
  expired: 'account.expired',
};

const emptyMessages = {
  upcoming: 'account.noUpcoming',
  past: 'account.noPast',
  cancelled: 'account.noCancelled',
  expired: 'account.noExpired',
};

function SearchLink() {
  const { t } = useI18n();
  return (
    <Link className="button button-accent" to="/">
      <Search size={18} aria-hidden="true" />
      {t('common.searchTrip')}
    </Link>
  );
}

function BookingGroups({ bookings }) {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const groups = groupBookings(bookings);
  const requested = params.get('show');
  const shown = Object.hasOwn(groupTitles, requested) ? requested : 'upcoming';

  return (
    <>
      <div role="group" aria-label={t('account.show')} className="mb-5 flex flex-wrap gap-2">
        {Object.entries(groupTitles).map(([id, title]) => (
          <button
            key={id}
            type="button"
            className="choice flex items-center gap-2 px-4 py-2"
            aria-pressed={id === shown}
            onClick={() => setParams(id === 'upcoming' ? {} : { show: id }, { replace: true })}
          >
            {t(title)}
            <span className="tabular-nums">
              {t('account.groupCount', { count: groups[id].length })}
            </span>
          </button>
        ))}
      </div>
      {groups[shown].length > 0
        ? (
          <ul aria-label={t(groupTitles[shown])} className="grid gap-4">
            {groups[shown].map((booking) => (
              <BookingCard key={booking.reference} booking={booking} />
            ))}
          </ul>
        )
        : (
          <div className="card p-6 sm:p-10">
            <h2 className="text-xl">{t(emptyMessages[shown])}</h2>
            {shown === 'upcoming' && (
              <p className="mt-2 text-ink-soft">{t('account.findTrip')}</p>
            )}
          </div>
        )}
    </>
  );
}

export function Bookings() {
  const { t } = useI18n();
  useTitle(t('common.myBookings'));
  const bookings = useLoad('bookings', api.listBookings, { refresh: true });

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl">{t('common.myBookings')}</h1>
        <SearchLink />
      </div>
      {bookings.loading && <Loading>{t('account.bookingsLoading')}</Loading>}
      {bookings.error && (
        <LoadError
          error={bookings.error}
          onRetry={bookings.reload}
          title={t('account.bookingsFailed')}
        />
      )}
      {bookings.data && <BookingGroups bookings={bookings.data} />}
    </>
  );
}

function PaymentRow({ booking, children }) {
  const { t, formatMoney } = useI18n();
  const { reference, trip, status, total } = booking;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line px-5 py-4 sm:px-6">
      <div className="min-w-0">
        <Link className="link" to={`/bookings/${reference}`}>
          {t('trip.route', { from: trip.from.name, to: trip.to.name })},{' '}
          <span className="reference">{reference}</span>
        </Link>
        <p className="text-sm text-ink-soft">{children}</p>
      </div>
      <div className="flex items-center gap-3">
        {/* A paid booking can be cancelled later, and its payment stays on record. */}
        {status === 'cancelled' && <StatusTag status={status} />}
        <span className="font-semibold tabular-nums">{formatMoney(total)}</span>
      </div>
    </li>
  );
}

function PaymentSection({ title, summary, empty, bookings, describe }) {
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 p-5 sm:px-6">
        <h2 className="text-xl">{title}</h2>
        <p className={bookings.length ? 'font-semibold tabular-nums' : 'text-ink-soft'}>
          {bookings.length ? summary(bookings) : empty}
        </p>
      </div>
      {bookings.length > 0 && (
        <ul>
          {bookings.map((booking) => (
            <PaymentRow key={booking.reference} booking={booking}>{describe(booking)}</PaymentRow>
          ))}
        </ul>
      )}
    </section>
  );
}

const totalOf = (bookings) => bookings.reduce((sum, booking) => sum + booking.total, 0);

export function Payments() {
  const { t, formatMoney, formatDateTime } = useI18n();
  useTitle(t('account.payments'));
  const { data, loading, error, reload } = useLoad('bookings', api.listBookings, { refresh: true });
  return (
    <>
      <h1 className="text-2xl">{t('account.payments')}</h1>
      <p className="mt-2 mb-6 text-ink-soft">
        {t('account.paymentsIntro')}
      </p>
      {loading && <Loading>{t('account.paymentsLoading')}</Loading>}
      {error && (
        <LoadError error={error} onRetry={reload} title={t('account.paymentsFailed')} />
      )}
      {data && (
        <div className="grid gap-5">
          <PaymentSection
            title={t('account.toPay')}
            empty={t('account.nothingToPay')}
            summary={(bookings) => t('account.toPaySummary', {
              count: bookings.length, total: formatMoney(totalOf(bookings)),
            })}
            bookings={data
              .filter((booking) => booking.status === 'reserved')
              .sort((a, b) => (a.paymentDeadline ?? '').localeCompare(b.paymentDeadline ?? ''))}
            describe={(booking) => {
              const agency = booking.trip.agency.name;
              if (!booking.paymentDeadline) return t('account.payAgencyAnytime', { agency });
              return t(isOverdue(booking) ? 'account.deadlineWas' : 'account.payAgency', {
                agency, date: formatDateTime(booking.paymentDeadline),
              });
            }}
          />
          <PaymentSection
            title={t('account.recorded')}
            empty={t('account.noneRecorded')}
            summary={(bookings) => t('count.payments', { count: bookings.length })}
            bookings={data
              .filter((booking) => booking.paidAt)
              .sort((a, b) => b.paidAt.localeCompare(a.paidAt))}
            describe={({ trip, paidAt }) => t('account.paidAgency', {
              agency: trip.agency.name, date: formatDateTime(paidAt),
            })}
          />
        </div>
      )}
    </>
  );
}

function ProfileForm() {
  const { t } = useI18n();
  const { user, setUser } = useSession();
  const [form, setForm] = useState({ name: user.name, phone: user.phone });
  const [errors, setErrors] = useState({});
  const [saved, setSaved] = useState(false);

  const saving = useAction(async () => {
    try {
      setUser(await api.updateMe(form));
      setSaved(true);
    } catch (error) {
      if (error.code !== 'VALIDATION') throw error;
      setErrors(error.fields);
    }
  });

  const bind = (name) => ({
    name,
    value: form[name],
    error: errors[name],
    onChange: (event) => {
      setForm({ ...form, [name]: event.target.value });
      setErrors({ ...errors, [name]: undefined });
      setSaved(false);
    },
  });

  function handleSubmit(event) {
    event.preventDefault();
    const found = onlyErrors({ name: nameError(form.name), phone: phoneError(form.phone) });
    setErrors(found);
    const [firstError] = Object.keys(found);
    if (firstError) event.currentTarget.elements.namedItem(firstError).focus();
    else saving.run();
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="card grid gap-5 p-5 sm:p-8">
      <div>
        <h2 className="text-xl">{t('account.contactTitle')}</h2>
        <p className="mt-1 text-sm text-ink-soft">
          {t('account.contactText')}
        </p>
      </div>
      <Field label={t('account.name')} autoComplete="name" {...bind('name')} />
      <Field label={t('account.phone')} type="tel" autoComplete="tel" {...bind('phone')} />
      {saving.error && (
        <ErrorAlert
          error={saving.error}
          title={t('account.saveUnconfirmed')}
          advice={t('account.saveRetry')}
        />
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="button" disabled={saving.busy}>
          {saving.busy ? t('account.saving') : t('account.save')}
        </button>
        <p role="status" className="font-semibold text-brand-deep">{saved && t('account.saved')}</p>
      </div>
    </form>
  );
}

/** The backend cannot change account details or passwords yet. */
function AccountDetails({ user }) {
  const { t } = useI18n();
  return (
    <dl className="card grid gap-4 p-5 sm:p-8">
      {[[t('account.name'), user.name], [t('account.email'), user.email]].map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-ink-soft">{label}</dt>
          <dd className="font-medium break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Profile() {
  const { t } = useI18n();
  useTitle(t('account.profile'));
  const { user } = useSession();
  if (config.live) {
    return (
      <>
        <h1 className="mb-6 text-2xl">{t('account.profile')}</h1>
        <AccountDetails user={user} />
      </>
    );
  }
  return (
    <>
      <h1 className="mb-6 text-2xl">{t('account.profile')}</h1>
      <div className="grid items-start gap-5 md:grid-cols-[1fr_20rem]">
        <ProfileForm />
        <section className="card p-5 sm:p-8" aria-labelledby="sign-in-title">
          <h2 id="sign-in-title" className="text-xl">{t('account.signInTitle')}</h2>
          <p className="mt-4 text-sm text-ink-soft">{t('account.email')}</p>
          <p className="font-medium break-words">{user.email}</p>
          {user.verified
            ? (
              <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-brand-deep">
                <BadgeCheck size={16} aria-hidden="true" />
                {t('account.verified')}
              </p>
            )
            : (
              <Link className="link text-sm" to="/verify-email?next=/profile">
                {t('account.verifyEmail')}
              </Link>
            )}
          <p className="mt-5 text-sm text-ink-soft">{t('account.password')}</p>
          <Link className="link" to="/forgot-password">{t('account.resetPassword')}</Link>
        </section>
      </div>
    </>
  );
}
