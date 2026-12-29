import { useRef, useState } from 'react';
import {
  Link, useLocation, useNavigate, useParams, useSearchParams,
} from 'react-router';
import { toast } from 'sonner';
import { api } from '../api/index.js';
import { BookingSteps } from '../components/BookingSteps.tsx';
import { MiniBus } from '../components/BusPlan.jsx';
import { HoldTimer } from '../components/HoldTimer.tsx';
import { PassHeading, TripPass } from '../components/TripPass.jsx';
import {
  Alert, ErrorAlert, Field, LoadError, Loading, PriceSummary, StatusTag,
} from '../components/ui.jsx';
import { config } from '../config.ts';
import {
  isMobileMoney, isOnSale, paymentDeadline, priceOfSeats,
} from '../domain/booking.ts';
import { layoutFor } from '../domain/layouts.ts';
import { checkoutUpdates } from '../domain/liveUpdates.ts';
import { readPassengers, tripUrl } from '../domain/search.ts';
import {
  contactErrors, idNumberError, nameError, phoneError,
} from '../domain/validation.ts';
import { useAction, useLoad, useTitle } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import { useSession } from '../state/session.tsx';
import { useAnswer } from './Info.jsx';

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

const passengerField = (seat) => `passenger-${seat}`;
const idField = (seat) => `id-${seat}`;

/** One name per seat, and an ID number for those who want to give one. The first seat is the lead passenger's unless they say otherwise. */
function PassengerFields({
  seats, leadName, leadTravels, onLeadTravels, names, onName, ids, onId, errors,
}) {
  const { t } = useI18n();
  const field = (seat) => (
    <Field
      key={seat}
      label={t('checkout.passengerSeat', { seat })}
      name={passengerField(seat)}
      autoComplete="off"
      value={names[seat] ?? ''}
      error={errors[passengerField(seat)]}
      onChange={(event) => onName(seat, event.target.value)}
    />
  );
  const idOf = (seat, className) => (
    <Field
      key={idField(seat)}
      className={className}
      label={t('passengerId.seat', { seat })}
      name={idField(seat)}
      autoComplete="off"
      maxLength={30}
      value={ids[seat] ?? ''}
      error={errors[idField(seat)]}
      onChange={(event) => onId(seat, event.target.value)}
    />
  );
  const [first, ...others] = seats;
  return (
    <fieldset className="mb-6">
      <legend className="text-xl font-semibold">{t('checkout.passengersTitle')}</legend>
      <p className="mt-1 mb-4 text-sm text-ink-soft">
        {t('checkout.passengersHint')}{' '}{t('passengerId.hint')}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="flex min-h-9 items-center gap-3">
            <input
              type="checkbox"
              className="size-5"
              checked={leadTravels}
              onChange={(event) => onLeadTravels(event.target.checked)}
            />
            {leadName.trim()
              ? t('checkout.leadTravelsNamed', { name: leadName.trim(), seat: first })
              : t('checkout.leadTravels', { seat: first })}
          </label>
        </div>
        {!leadTravels && field(first)}
        {idOf(first, leadTravels ? 'sm:col-span-2' : '')}
        {others.flatMap((seat) => [field(seat), idOf(seat)])}
      </div>
    </fieldset>
  );
}

function Choice({ name, value, checked, onChange, title, children }) {
  return (
    <label
      className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${checked ? 'border-brand-deep bg-brand-pale' : 'border-line hover:border-brand'}`}
    >
      <input
        type="radio"
        className="mt-1 size-5 flex-none"
        name={name}
        value={value}
        checked={checked}
        onChange={() => onChange(value)}
      />
      <span>
        <span className="block font-semibold">{title}</span>
        {children && <span className="block text-sm text-ink-soft">{children}</span>}
      </span>
    </label>
  );
}

function PaymentFields({
  trip, seatCount, choice, onChoice, method, onMethod, payPhone, onPayPhone, errors,
}) {
  const { t, payAtCounter, formatDateTime } = useI18n();
  const atAgency = (
    <>
      {payAtCounter(trip.agency)}{' '}
      {config.live
        ? t('checkout.payAgencyLive')
        : t('checkout.payAgencyBy', {
          count: seatCount, date: formatDateTime(paymentDeadline(trip.departure)),
        })}
    </>
  );
  if (!config.payOnline) {
    return (
      <section className="mb-6" aria-labelledby="payment-title">
        <h2 id="payment-title" className="text-xl">{t('checkout.payCashTitle')}</h2>
        <div className="mt-4 rounded-xl border border-line p-4">
          <p className="font-semibold">{t('checkout.payAgency')}</p>
          <p className="text-sm text-ink-soft">{atAgency}</p>
        </div>
      </section>
    );
  }
  return (
    <fieldset className="mb-6">
      <legend className="text-xl font-semibold">{t('checkout.payHow')}</legend>
      <div className="mt-4 grid gap-3">
        <Choice
          name="paymentChoice"
          value="online"
          checked={choice === 'online'}
          onChange={onChoice}
          title={t('checkout.payNow')}
        >
          {t('checkout.payNowText')}
        </Choice>
        <Choice
          name="paymentChoice"
          value="agency"
          checked={choice === 'agency'}
          onChange={onChoice}
          title={t('checkout.payAgency')}
        >
          {atAgency}
        </Choice>
      </div>
      {choice === 'online' && (
        <div className="mt-5 grid gap-4 rounded-xl border border-line p-4">
          <fieldset>
            <legend className="mb-2 text-sm font-medium">{t('checkout.payMethod')}</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {config.paymentMethods.map((id) => (
                <Choice
                  key={id}
                  name="method"
                  value={id}
                  checked={method === id}
                  onChange={onMethod}
                  title={t(`paymentMethod.${id}`)}
                />
              ))}
            </div>
          </fieldset>
          {isMobileMoney(method)
            ? (
              <Field
                label={t('checkout.payPhone')}
                hint={t('checkout.payPhoneHint')}
                name="payPhone"
                type="tel"
                autoComplete="tel"
                value={payPhone}
                error={errors.payPhone}
                onChange={(event) => onPayPhone(event.target.value)}
              />
            )
            : <p className="text-sm text-ink-soft">{t('checkout.cardText')}</p>}
          {config.preview && <p className="text-sm text-ink-soft">{t('checkout.payPreview')}</p>}
        </div>
      )}
    </fieldset>
  );
}

function ReserveForm({
  trip, seats, price, holdId, priceChanged, onPriceChange, onSeatsTaken,
}) {
  const { t, formatMoney } = useI18n();
  const navigate = useNavigate();
  const { user, setUser, contactDraft, setContactDraft } = useSession();
  const answerText = useAnswer();
  const getKey = useIdempotencyKey();
  const [errors, setErrors] = useState({});
  const [leadTravels, setLeadTravels] = useState(true);
  const [names, setNames] = useState({});
  const [ids, setIds] = useState({});
  const [choice, setChoice] = useState('agency');
  const [method, setMethod] = useState(config.paymentMethods[0]);
  const contact = contactDraft ?? { name: user.name, phone: user.phone, email: user.email };
  const [payPhone, setPayPhone] = useState(null);
  const phone = payPhone ?? contact.phone ?? '';
  const isOnline = choice === 'online';

  const passengers = seats.map((seat, index) => ({
    seat,
    name: (index === 0 && leadTravels ? contact.name : names[seat] ?? '').trim(),
    ...(ids[seat]?.trim() && { idNumber: ids[seat].trim() }),
  }));

  function findErrors() {
    const found = { ...contactErrors(contact) };
    for (const [index, { seat, name, idNumber }] of passengers.entries()) {
      if (idNumberError(idNumber)) found[idField(seat)] = 'idNumber';
      if (index === 0 && leadTravels) continue;
      if (nameError(name)) found[passengerField(seat)] = 'passengerName';
    }
    if (isOnline && isMobileMoney(method)) {
      const problem = phoneError(phone);
      if (problem) found.payPhone = problem;
    }
    return found;
  }

  const reserving = useAction(async () => {
    const cleaned = {
      name: contact.name.trim(), phone: contact.phone.trim(), email: contact.email.trim(),
    };
    const request = {
      tripId: trip.id,
      seats,
      contact: cleaned,
      passengers,
      paymentChoice: choice,
      holdId,
      expectedTotal: price.total,
    };
    let booking;
    try {
      booking = await api.createBooking(request, getKey(request));
    } catch (error) {
      if (error.code === 'SEATS_TAKEN') onSeatsTaken(error.details.seats);
      else if (error.code === 'PRICE_CHANGED') onPriceChange(error.details);
      else if (error.code === 'VALIDATION') setErrors(error.fields);
      else if (error.code === 'UNVERIFIED') setUser({ ...user, verified: false });
      else throw error;
      return;
    }
    setContactDraft(null);
    const { reference } = booking;
    if (!isOnline) {
      navigate(`/bookings/${reference}`, { replace: true, state: { isNew: true } });
      return;
    }
    // The booking exists now. If the payment can't start, the passenger can retry from its page.
    try {
      const payment = await api.startPayment(reference, { method, phone: phone.trim() });
      navigate(`/bookings/${reference}/pay?payment=${payment.id}`, { replace: true });
      // Going back from the provider's page then shows the payment's status.
      if (payment.url) window.location.assign(payment.url);
    } catch {
      toast.error(t('pay.startFailed'));
      navigate(`/bookings/${reference}/pay`, { replace: true });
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

  const clearError = (name) => setErrors((current) => ({ ...current, [name]: undefined }));

  function handleSubmit(event) {
    event.preventDefault();
    const found = findErrors();
    setErrors(found);
    const [firstError] = Object.keys(found);
    if (firstError) event.currentTarget.elements.namedItem(firstError)?.focus();
    else reserving.run();
  }

  const total = formatMoney(price.total);
  let buttonLabel = isOnline
    ? t('checkout.reserveAndPay', { total })
    : t('checkout.reserve', { count: seats.length });
  if (priceChanged) buttonLabel = t('checkout.acceptPrice', { total });
  if (reserving.busy) buttonLabel = t('checkout.reserving');

  return (
    <form noValidate onSubmit={handleSubmit}>
      <h2 className="text-xl">{t('checkout.contactTitle')}</h2>
      <div className="mt-5 mb-8 grid gap-5 sm:grid-cols-2">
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
      </div>
      <PassengerFields
        seats={seats}
        leadName={contact.name ?? ''}
        leadTravels={leadTravels}
        onLeadTravels={(value) => {
          setLeadTravels(value);
          clearError(passengerField(seats[0]));
        }}
        names={names}
        onName={(seat, name) => {
          setNames((current) => ({ ...current, [seat]: name }));
          clearError(passengerField(seat));
        }}
        ids={ids}
        onId={(seat, id) => {
          setIds((current) => ({ ...current, [seat]: id }));
          clearError(idField(seat));
        }}
        errors={errors}
      />
      <PaymentFields
        trip={trip}
        seatCount={seats.length}
        choice={choice}
        onChoice={setChoice}
        method={method}
        onMethod={setMethod}
        payPhone={phone}
        onPayPhone={(value) => {
          setPayPhone(value);
          clearError('payPhone');
        }}
        errors={errors}
      />
      <details className="mb-6 rounded-xl bg-canvas px-4 py-3">
        <summary className="cursor-pointer font-semibold">{t('checkout.policyTitle')}</summary>
        <p className="mt-2 text-sm text-ink-soft">{answerText('help.cancelAnswer')}</p>
      </details>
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
          {reserving.error.code === 'UNPAID_LIMIT' && (
            <Link className="link mt-2 inline-block" to="/passenger/bookings">
              {t('common.myBookings')}
            </Link>
          )}
        </div>
      )}
      <button type="submit" className="button w-full" disabled={reserving.busy}>
        {buttonLabel}
      </button>
    </form>
  );
}

function CheckoutContent({
  trip, seats, passengers, hold, onHoldChange, onPriceChange,
}) {
  const {
    t, rich, formatDateTime, seatMessage, describeSeats,
  } = useI18n();
  const navigate = useNavigate();
  const count = seats.length;
  const { user, contactDraft } = useSession();
  const [priceChanged, setPriceChanged] = useState(false);
  const [rejected, setRejected] = useState([]);
  const [expired, setExpired] = useState(!hold);

  const isFree = (id) => trip.seats.some((seat) => seat.id === id && seat.status === 'free');
  const lost = seats.filter((id) => rejected.includes(id) || !isFree(id));
  // The backend agrees the price when it holds the seats.
  const price = hold?.total === undefined
    ? priceOfSeats(trip, seats) : { subtotal: hold.total, fee: 0, total: hold.total };
  const planSeats = trip.seats.map((seat) => ({
    ...seat,
    status: seats.includes(seat.id) && !lost.includes(seat.id) ? 'yours' : 'taken',
  }));

  // Keep the seats in the address so the seat page can show them again, or explain what happened.
  const seatQuery = { passengers, seats: seats.join(',') };
  const seatsUrl = tripUrl(trip, '/seats', {
    ...seatQuery, ...(hold && !expired && { hold: hold.holdId }),
  });

  function onExpire() {
    setExpired(true);
    toast.warning(t('hold.expiredToast', { count }));
    navigate(tripUrl(trip, '/seats', seatQuery), { replace: true });
  }

  let step;
  if (!isOnSale(trip)) {
    step = (
      <Alert title={t('common.bookingClosed')}>
        <Link className="link" to="/">{t('checkout.searchAnother')}</Link>
      </Alert>
    );
  } else if (config.live && !user) {
    // The backend can't tell whose seats these are until they sign in.
    step = <AccountStep user={user} seatCount={count} />;
  } else if (lost.length) {
    step = (
      <div>
        <Alert title={seatMessage('seat.unavailable', lost)}>
          {(rejected.length > 0 || contactDraft) && <p>{t('checkout.detailsKept')}</p>}
          {user && (
            <p>
              {rich('checkout.alreadyTried', {}, {
                link: (text) => <Link className="link" to="/passenger/bookings">{text}</Link>,
              })}
            </p>
          )}
        </Alert>
        <Link className="button mt-5" to={seatsUrl}>
          {t('checkout.chooseOther', { count })}
        </Link>
      </div>
    );
  } else if (expired) {
    step = (
      <div>
        <Alert title={t('hold.expiredTitle', { count })}>
          <p>{t('hold.expiredText', { count })}</p>
        </Alert>
        <Link className="button mt-5" to={seatsUrl}>{t('hold.again', { count })}</Link>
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
        holdId={hold.holdId}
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
      <div className="mb-5"><BookingSteps current="details" /></div>
      <Link to={seatsUrl} className="link">{t('checkout.backToSeats')}</Link>
      <div className="mt-6">
        <PassHeading title={t('checkout.heading')} />
      </div>
      {hold && !expired && !lost.length && (
        <div className="mb-6">
          <HoldTimer
            expiresAt={hold.expiresAt}
            seatCount={count}
            onExpire={onExpire}
            onExtend={hold.extensionsLeft > 0
              ? async () => onHoldChange(await api.extendHold(hold.holdId)) : undefined}
          />
        </div>
      )}
      <TripPass
        trip={trip}
        label={t('trip.agency')}
        value={trip.agency.name}
        tag={<StatusTag status="draft" />}
        fields={[
          [t('trip.class'), t(`tripClass.${trip.travelClass}`)],
          [t('trip.departure'), formatDateTime(trip.departure)],
          [t('seat.label', { count }), describeSeats(layout, seats)],
          ...(config.live ? [] : [
            [t('checkout.payBy'), formatDateTime(paymentDeadline(trip.departure))],
          ]),
        ]}
      >
        <MiniBus layout={layout} seats={planSeats} className="h-auto w-full max-w-52" />
        <div className="w-full">
          <h2 className="mb-3 text-lg">{t('price.title')}</h2>
          <PriceSummary seatCount={seats.length} {...price} />
        </div>
      </TripPass>
      <div className="card my-6 p-5 sm:p-8">{step}</div>
    </div>
  );
}

export function Checkout() {
  const { t } = useI18n();
  useTitle(t('checkout.title'));
  const { tripId } = useParams();
  const [params] = useSearchParams();
  const { loading, user, error: sessionError, retry } = useSession();
  const holdId = params.get('hold');
  // Check the seats again whenever the traveler signs in or verifies their email.
  const from = params.get('from');
  const to = params.get('to');
  const key = user === undefined
    ? null : `${tripId}:${from}:${to}:${holdId}:${user?.email}:${user?.verified}`;
  const trip = useLoad(key, () => api.getTrip(tripId, { holdId, from, to }), {
    live: checkoutUpdates(tripId),
  });
  const canAskForHold = holdId && (!config.live || user);
  const hold = useLoad(canAskForHold ? `hold:${holdId}` : null, () => api.getHold(holdId));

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
  if (loading || trip.loading || hold.loading) {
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
  // An expired hold is an answer, not a failure; anything else can be retried.
  if (hold.error && hold.error.code !== 'HOLD_EXPIRED') {
    return (
      <div className="wrap">
        <LoadError error={hold.error} onRetry={hold.reload} heading={t('checkout.title')} />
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
          to={tripUrl(trip.data, '/seats', { passengers: readPassengers(params) })}
        >
          {t('seat.choose', { count: readPassengers(params) })}
        </Link>
      </div>
    );
  }

  // A hold for other seats doesn't count.
  const held = hold.data && seats.every((id) => hold.data.seats.includes(id)) ? hold.data : null;
  return (
    <CheckoutContent
      key={held?.holdId ?? 'none'}
      trip={trip.data}
      seats={seats}
      passengers={passengers}
      hold={held}
      onHoldChange={hold.setData}
      onPriceChange={(changes) => trip.setData({ ...trip.data, ...changes })}
    />
  );
}
