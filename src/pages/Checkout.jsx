import { Wallet } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api/index.js';
import { MiniBus } from '../components/BusPlan.jsx';
import { PassBanner, PassHeading, TripPass } from '../components/TripPass.jsx';
import {
  Alert, ErrorAlert, Field, LoadError, Loading, PriceSummary, StatusTag,
} from '../components/ui.jsx';
import { isOpenForBooking, paymentDeadline, priceFor } from '../domain/booking.ts';
import { config } from '../config.ts';
import { layoutFor } from '../domain/layouts.ts';
import { readPassengers } from '../domain/search.ts';
import { contactErrors } from '../domain/validation.ts';
import { useAction, useLoad, useTitle } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import { useSession } from '../state/session.tsx';

/** Reuse the key when the same request is retried, and make a new one when it changes. */
function useIdempotencyKey() {
  const saved = useRef({ body: null, key: null });
  return (request) => {
    const body = JSON.stringify(request);
    if (saved.current.body !== body) saved.current = { body, key: crypto.randomUUID() };
    return saved.current.key;
  };
}

function AccountStep({ user, seatCount }) {
  const { t } = useI18n();
  const { pathname, search } = useLocation();
  const next = encodeURIComponent(pathname + search);
  if (user) {
    return (
      <section>
        <h2 className="text-xl">{t('checkout.verifyTitle')}</h2>
        <p className="mt-2 mb-5">
          {t('checkout.verifyText', { count: seatCount, email: user.email })}
        </p>
        <Link
          className="button"
          to={`/verify-email?email=${encodeURIComponent(user.email)}&next=${next}`}
        >
          {t('auth.verify')}
        </Link>
      </section>
    );
  }
  return (
    <section>
      <h2 className="text-xl">{t('checkout.signInTitle')}</h2>
      <p className="mt-2 mb-5 max-w-[55ch]">
        {t('checkout.signInText', { count: seatCount })}
      </p>
      <div className="flex flex-wrap gap-3">
        <Link className="button" to={`/sign-in?next=${next}`}>{t('common.signIn')}</Link>
        <Link className="button button-quiet" to={`/register?next=${next}`}>
          {t('common.createAccount')}
        </Link>
      </div>
    </section>
  );
}

function ReserveForm({ trip, seats, price, priceChanged, onPriceChange, onSeatsTaken }) {
  const { t, formatMoney } = useI18n();
  const navigate = useNavigate();
  const { user, setUser, contactDraft, setContactDraft } = useSession();
  const getKey = useIdempotencyKey();
  const [errors, setErrors] = useState({});
  const contact = contactDraft ?? {
    name: user.name, phone: user.phone, email: user.email, idNumber: '',
  };
  const check = (values) => ({
    ...contactErrors(values),
    // The backend records an identity number for each booking.
    ...(config.live && !values.idNumber?.trim() && { idNumber: 'idNumber' }),
  });

  const reserving = useAction(async () => {
    const cleaned = {
      name: contact.name.trim(), phone: contact.phone.trim(), email: contact.email.trim(),
      ...(config.live && { idNumber: contact.idNumber.trim() }),
    };
    const request = { tripId: trip.id, seats, contact: cleaned, expectedTotal: price.total };
    try {
      const booking = await api.createBooking(request, getKey(request));
      setContactDraft(null);
      navigate(`/bookings/${booking.reference}`, { replace: true, state: { isNew: true } });
    } catch (error) {
      if (error.code === 'SEATS_TAKEN') onSeatsTaken(error.details.seats);
      else if (error.code === 'PRICE_CHANGED') onPriceChange(error.details);
      else if (error.code === 'VALIDATION') setErrors(error.fields);
      else if (error.code === 'UNVERIFIED') setUser({ ...user, verified: false });
      else throw error;
    }
  });

  function bind(name) {
    return {
      name,
      value: contact[name] ?? '',
      error: errors[name],
      onChange: (event) => {
        setContactDraft({ ...contact, [name]: event.target.value });
        setErrors((current) => ({ ...current, [name]: undefined }));
      },
    };
  }

  function handleSubmit(event) {
    event.preventDefault();
    const found = check(contact);
    setErrors(found);
    const [firstError] = Object.keys(found);
    if (firstError) event.currentTarget.elements.namedItem(firstError).focus();
    else reserving.run();
  }

  const total = formatMoney(price.total);
  let buttonLabel = t('checkout.reserve', { count: seats.length });
  if (priceChanged) buttonLabel = t('checkout.acceptPrice', { total });
  if (reserving.busy) buttonLabel = t('checkout.reserving');

  return (
    <form noValidate onSubmit={handleSubmit}>
      <h2 className="text-xl">{t('checkout.contactTitle')}</h2>
      <div className="mt-5 mb-6 grid gap-5 sm:grid-cols-2">
        <Field
          label={t('checkout.name')}
          autoComplete="name"
          className="sm:col-span-2"
          {...bind('name')}
        />
        <Field
          label={t('checkout.phone')}
          type="tel"
          autoComplete="tel"
          hint={t('checkout.phoneHint')}
          {...bind('phone')}
        />
        <Field
          label={t('checkout.email')}
          type="email"
          autoComplete="email"
          hint={t('checkout.emailHint')}
          {...bind('email')}
        />
        {config.live && (
          <Field label={t('checkout.idNumber')} className="sm:col-span-2" {...bind('idNumber')} />
        )}
      </div>
      {priceChanged && (
        <div className="mb-5 max-w-xl">
          <Alert title={t('checkout.newTotal', { total })}>
            <p>{t('checkout.newTotalText')}</p>
          </Alert>
        </div>
      )}
      {reserving.error && (
        <div className="mb-5 max-w-xl">
          <ErrorAlert
            error={reserving.error}
            title={t('checkout.unconfirmed')}
            advice={t('checkout.unconfirmedText')}
          />
        </div>
      )}
      <button type="submit" className="button w-full" disabled={reserving.busy}>
        {buttonLabel}
      </button>
    </form>
  );
}

function CheckoutContent({ trip, seats, passengers, onPriceChange }) {
  const {
    t, rich, formatDateTime, seatMessage, describeSeats, localized,
  } = useI18n();
  const count = seats.length;
  const { user } = useSession();
  const [priceChanged, setPriceChanged] = useState(false);
  const [rejected, setRejected] = useState([]);

  const isFree = (id) => trip.seats.some((seat) => seat.id === id && seat.status === 'free');
  const lost = seats.filter((id) => rejected.includes(id) || !isFree(id));
  const price = priceFor(trip.seatPrice, seats.length, trip.feeRate);
  const planSeats = trip.seats.map((seat) => ({
    ...seat,
    status: seats.includes(seat.id) && !lost.includes(seat.id) ? 'yours' : 'taken',
  }));

  // Keep the lost seats in the address so the seat page can explain what happened.
  const seatQuery = new URLSearchParams({
    passengers: String(passengers), seats: seats.join(','),
  });
  const seatsUrl = `/trips/${trip.id}/seats?${seatQuery}`;

  let step;
  if (!isOpenForBooking(trip.departure)) {
    step = (
      <Alert title={t('common.bookingClosed')}>
        <Link className="link" to="/">{t('checkout.searchAnother')}</Link>
      </Alert>
    );
  } else if (lost.length) {
    step = (
      <div>
        <Alert title={seatMessage('seat.unavailable', lost)}>
          {rejected.length > 0 && <p>{t('checkout.detailsKept')}</p>}
          {user && (
            <p>
              {rich('checkout.alreadyTried', {}, {
                link: (text) => <Link className="link" to="/bookings">{text}</Link>,
              })}
            </p>
          )}
        </Alert>
        <Link className="button mt-5" to={seatsUrl}>
          {t('checkout.chooseOther', { count })}
        </Link>
      </div>
    );
  } else if (!user?.verified) {
    step = <AccountStep user={user} seatCount={seats.length} />;
  } else {
    step = (
      <ReserveForm
        trip={trip}
        seats={seats}
        price={price}
        priceChanged={priceChanged}
        onSeatsTaken={setRejected}
        onPriceChange={(changes) => {
          setPriceChanged(true);
          onPriceChange(changes);
        }}
      />
    );
  }

  const layout = layoutFor(trip);
  return (
    <div className="wrap max-w-[58rem] py-8 lg:py-10">
      <Link to={seatsUrl} className="link">{t('checkout.backToSeats')}</Link>
      <div className="mt-6">
        <PassHeading title={t('checkout.heading')}>
          <p>{t('checkout.notHeld', { count })}</p>
        </PassHeading>
      </div>
      <TripPass
        trip={trip}
        label={t('trip.agency')}
        value={trip.agency.name}
        tag={<StatusTag status="draft" />}
        fields={[
          [t('trip.class'), t(`tripClass.${trip.travelClass}`)],
          [t('trip.departure'), formatDateTime(trip.departure)],
          [t('seat.label', { count }), describeSeats(layout, seats)],
          ...(config.live ? [] : [[t('checkout.payBy'), formatDateTime(paymentDeadline(trip.departure))]]),
        ]}
      >
        <MiniBus layout={layout} seats={planSeats} className="h-auto w-full max-w-52" />
        <div className="w-full">
          <h2 className="mb-3 text-lg">{t('price.title')}</h2>
          <PriceSummary seatCount={seats.length} {...price} />
        </div>
      </TripPass>
      <div className="card my-6 p-5 sm:p-8">{step}</div>
      <PassBanner icon={Wallet} title={t('checkout.payTitle')}>
        {localized(trip.agency.paymentInstructions)}{' '}
        {!config.live && t('checkout.releaseWarning', { count })}
      </PassBanner>
    </div>
  );
}

export function Checkout() {
  const { t } = useI18n();
  useTitle(t('checkout.title'));
  const { tripId } = useParams();
  const [params] = useSearchParams();
  const { loading, user, error: sessionError, retry } = useSession();
  // Check the seats again whenever the traveler signs in or verifies their email.
  const key = user === undefined ? null : `${tripId}:${user?.email}:${user?.verified}`;
  const trip = useLoad(key, () => api.getTrip(tripId));

  if (sessionError) {
    return (
      <div className="wrap">
        <LoadError
          error={sessionError}
          onRetry={retry}
          heading={t('checkout.title')}
          title={t('common.sessionCheckFailed')}
        />
      </div>
    );
  }
  if (loading || trip.loading) {
    return (
      <div className="wrap">
        <Loading>{t('checkout.loading', { count: readPassengers(params) })}</Loading>
      </div>
    );
  }
  if (trip.error) {
    return (
      <div className="wrap">
        <LoadError error={trip.error} onRetry={trip.reload} heading={t('checkout.title')} />
      </div>
    );
  }

  const seats = [...new Set((params.get('seats') ?? '').split(',').filter(Boolean))];
  const passengers = Number(params.get('passengers'));
  const areKnown = seats.every((id) => trip.data.seats.some((seat) => seat.id === id));
  if (!seats.length || seats.length !== passengers || !areKnown) {
    return (
      <div className="wrap py-10">
        <h1 className="text-2xl">
          {t('checkout.chooseFirst', { count: readPassengers(params) })}
        </h1>
        <p className="mt-2 mb-5">{t('checkout.oneEach')}</p>
        <Link
          className="button"
          to={`/trips/${tripId}/seats?passengers=${readPassengers(params)}`}
        >
          {t('seat.choose', { count: readPassengers(params) })}
        </Link>
      </div>
    );
  }

  return (
    <CheckoutContent
      trip={trip.data}
      seats={seats}
      passengers={passengers}
      onPriceChange={(changes) => trip.setData({ ...trip.data, ...changes })}
    />
  );
}
