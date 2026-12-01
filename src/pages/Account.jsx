import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { api } from '../api/index.js';
import { Alert, Field, LoadError, Loading, StatusTag } from '../components/ui.jsx';
import { formatMoney, groupBookings, seatList } from '../domain/booking.js';
import { formatDateTime } from '../domain/time.js';
import { nameError, onlyErrors, phoneError } from '../domain/validation.js';
import { useAction, useLoad, useTitle } from '../hooks.js';
import { useSession } from '../state/session.jsx';

const tabs = [['/bookings', 'Bookings'], ['/payments', 'Payments'], ['/profile', 'Profile']];

export function AccountLayout() {
  return (
    <div className="wrap py-8 lg:py-10">
      <nav aria-label="Account" className="mb-8 flex gap-6 border-b border-line">
        {tabs.map(([to, label]) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `-mb-px border-b-2 py-3 font-medium ${isActive ? 'border-brand text-brand-deep' : 'border-transparent text-ink-soft hover:text-ink'}`}
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}

function BookingRow({ booking }) {
  const { trip, seats, status, reference } = booking;
  return (
    <li className="card grid gap-4 p-5 sm:grid-cols-[1fr_auto] sm:items-center sm:px-6">
      <div>
        <h3 className="text-lg">
          <Link className="link" to={`/bookings/${reference}`}>
            {trip.from.name} to {trip.to.name}
          </Link>
        </h3>
        <p className="mt-1">{formatDateTime(trip.departure)} with {trip.agency.name}</p>
        <p className="text-ink-soft">
          {seatList(seats)}, reference <span className="reference">{reference}</span>
        </p>
        {status === 'reserved' && (
          <p className="mt-1 font-semibold">Pay by {formatDateTime(booking.paymentDeadline)}</p>
        )}
      </div>
      <div className="flex items-center gap-4 sm:flex-col sm:items-end sm:gap-2">
        <StatusTag status={status} />
        <span className="font-semibold tabular-nums">{formatMoney(booking.total)}</span>
      </div>
    </li>
  );
}

const groupTitles = [
  ['upcoming', 'Upcoming'], ['past', 'Past'], ['cancelled', 'Cancelled'], ['expired', 'Expired'],
];

export function Bookings() {
  useTitle('My bookings');
  const bookings = useLoad('bookings', api.listBookings);
  const groups = bookings.data && groupBookings(bookings.data);

  return (
    <>
      <h1 className="text-2xl">My bookings</h1>
      {bookings.loading && <Loading>Loading your bookings</Loading>}
      {bookings.error && <LoadError error={bookings.error} onRetry={bookings.reload} />}
      {bookings.data?.length === 0 && (
        <div className="py-8">
          <p className="mb-5 text-lg">You have no bookings. Find a trip and choose your seat.</p>
          <Link className="button" to="/">Search for a trip</Link>
        </div>
      )}
      {groups && groupTitles.filter(([id]) => groups[id].length).map(([id, title]) => (
        <section key={id} className="mt-8" aria-labelledby={`${id}-title`}>
          <h2 id={`${id}-title`} className="text-xl">{title}</h2>
          <ul className="mt-4 grid gap-3">
            {groups[id].map((booking) => <BookingRow key={booking.reference} booking={booking} />)}
          </ul>
        </section>
      ))}
    </>
  );
}

function PaymentList({ title, empty, bookings, describe }) {
  return (
    <section className="mt-8">
      <h2 className="text-xl">{title}</h2>
      {bookings.length === 0
        ? <p className="mt-2">{empty}</p>
        : (
          <ul className="mt-4 grid gap-3">
            {bookings.map((booking) => (
              <li
                key={booking.reference}
                className="card flex flex-wrap items-center justify-between gap-3 p-5 sm:px-6"
              >
                <div>
                  <Link className="link reference" to={`/bookings/${booking.reference}`}>
                    {booking.reference}
                  </Link>
                  <p>{describe(booking)}</p>
                </div>
                <span className="text-lg font-semibold tabular-nums">{formatMoney(booking.total)}</span>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

export function Payments() {
  useTitle('Payments');
  const { data, loading, error, reload } = useLoad('bookings', api.listBookings);
  return (
    <>
      <h1 className="text-2xl">Payments</h1>
      <p className="mt-2">You pay the agency in person. Payments appear here once staff record them.</p>
      {loading && <Loading>Loading your payments</Loading>}
      {error && <LoadError error={error} onRetry={reload} />}
      {data && (
        <>
          <PaymentList
            title="To pay"
            empty="You have nothing to pay."
            bookings={data.filter((booking) => booking.status === 'reserved')}
            describe={({ trip, paymentDeadline }) =>
              `Pay ${trip.agency.name} by ${formatDateTime(paymentDeadline)}`}
          />
          <PaymentList
            title="Recorded payments"
            empty="No payments have been recorded."
            bookings={data.filter((booking) => booking.paidAt)}
            describe={({ trip, paidAt }) =>
              `Paid to ${trip.agency.name}, recorded on ${formatDateTime(paidAt)}`}
          />
        </>
      )}
    </>
  );
}

export function Profile() {
  useTitle('Profile');
  const { user, setUser } = useSession();
  const [form, setForm] = useState({ name: user.name, phone: user.phone });
  const [errors, setErrors] = useState({});
  const [saved, setSaved] = useState(false);

  const saving = useAction(async () => {
    setUser(await api.updateMe(form));
    setSaved(true);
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
    <>
      <h1 className="text-2xl">Profile</h1>
      <form noValidate onSubmit={handleSubmit} className="card mt-6 grid max-w-lg gap-5 p-5 sm:p-8">
        <div>
          <p className="text-sm font-medium">Email</p>
          <p className="break-words">{user.email}</p>
        </div>
        <Field label="Full name" autoComplete="name" {...bind('name')} />
        <Field label="Phone number" type="tel" autoComplete="tel" {...bind('phone')} />
        {saving.error && (
          <Alert title="Your changes were not saved">
            <p>Check your connection, then save again.</p>
          </Alert>
        )}
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" className="button" disabled={saving.busy}>
            {saving.busy ? 'Saving…' : 'Save changes'}
          </button>
          <p role="status" className="font-semibold text-brand-deep">{saved && 'Changes saved'}</p>
        </div>
      </form>
    </>
  );
}
