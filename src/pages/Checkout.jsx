import { Wallet } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api/index.js';
import { MiniBus } from '../components/BusPlan.jsx';
import { PassBanner, PassHeading, TripPass } from '../components/TripPass.jsx';
import {
  Alert, Field, LoadError, Loading, PriceSummary, StatusTag,
} from '../components/ui.jsx';
import {
  formatMoney, isOpenForBooking, paymentDeadline, priceFor, seatList, seatWord,
} from '../domain/booking.js';
import { describeSeats, layouts } from '../domain/layouts.js';
import { readPassengers } from '../domain/search.js';
import { formatDateTime } from '../domain/time.js';
import { contactErrors } from '../domain/validation.js';
import { useAction, useLoad, useTitle } from '../hooks.js';
import { useSession } from '../state/session.jsx';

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
  const { pathname, search } = useLocation();
  const next = encodeURIComponent(pathname + search);
  if (user) {
    return (
      <section>
        <h2 className="text-xl">Verify your email to reserve</h2>
        <p className="mt-2 mb-5">
          Your account uses {user.email}. After you verify it, you’ll come back here and we’ll check
          your {seatWord(seatCount)} again.
        </p>
        <Link
          className="button"
          to={`/verify-email?email=${encodeURIComponent(user.email)}&next=${next}`}
        >
          Verify email
        </Link>
      </section>
    );
  }
  return (
    <section>
      <h2 className="text-xl">Sign in to reserve</h2>
      <p className="mt-2 mb-5 max-w-[55ch]">
        Use your account to open or cancel your booking on any device. After you sign in, you’ll
        come back here and we’ll check your {seatWord(seatCount)} again.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link className="button" to={`/sign-in?next=${next}`}>Sign in</Link>
        <Link className="button button-quiet" to={`/register?next=${next}`}>Create account</Link>
      </div>
    </section>
  );
}

function ReserveForm({ trip, seats, price, priceChanged, onPriceChange, onSeatsTaken }) {
  const navigate = useNavigate();
  const { user, setUser, contactDraft, setContactDraft } = useSession();
  const getKey = useIdempotencyKey();
  const [errors, setErrors] = useState({});
  const contact = contactDraft ?? { name: user.name, phone: user.phone, email: user.email };

  const reserving = useAction(async () => {
    const cleaned = {
      name: contact.name.trim(), phone: contact.phone.trim(), email: contact.email.trim(),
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
      else if (error.code === 'UNAUTHENTICATED') setUser(null);
      else throw error;
    }
  });

  function bind(name) {
    return {
      name,
      value: contact[name],
      error: errors[name],
      onChange: (event) => {
        setContactDraft({ ...contact, [name]: event.target.value });
        setErrors((current) => ({ ...current, [name]: undefined }));
      },
    };
  }

  function handleSubmit(event) {
    event.preventDefault();
    const found = contactErrors(contact);
    setErrors(found);
    const [firstError] = Object.keys(found);
    if (firstError) event.currentTarget.elements.namedItem(firstError).focus();
    else reserving.run();
  }

  let buttonLabel = `Reserve ${seatWord(seats.length)}`;
  if (priceChanged) buttonLabel = `Accept ${formatMoney(price.total)} and reserve`;

  return (
    <form noValidate onSubmit={handleSubmit}>
      <h2 className="text-xl">Who should the agency contact?</h2>
      <div className="mt-5 mb-6 grid gap-5 sm:grid-cols-2">
        <Field
          label="Lead passenger’s full name"
          autoComplete="name"
          className="sm:col-span-2"
          {...bind('name')}
        />
        <Field
          label="Phone number"
          type="tel"
          autoComplete="tel"
          hint="Add the country code if it is outside Cameroon."
          {...bind('phone')}
        />
        <Field
          label="Email"
          type="email"
          autoComplete="email"
          hint="We’ll use this for booking updates."
          {...bind('email')}
        />
      </div>
      {priceChanged && (
        <div className="mb-5 max-w-xl">
          <Alert title={`The total is now ${formatMoney(price.total)}`}>
            <p>Nothing has been reserved. Check the new price before you continue.</p>
          </Alert>
        </div>
      )}
      {reserving.error && (
        <div className="mb-5 max-w-xl">
          <Alert title={reserving.error.code
            ? reserving.error.message
            : 'We could not confirm your reservation'}
          >
            {!reserving.error.code && (
              <p>
                Check your connection, then reserve again. Keep the same details and you won’t be
                booked twice.
              </p>
            )}
          </Alert>
        </div>
      )}
      <button type="submit" className="button w-full" disabled={reserving.busy}>
        {reserving.busy ? 'Reserving…' : buttonLabel}
      </button>
    </form>
  );
}

function CheckoutContent({ trip, seats, passengers, onPriceChange }) {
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
      <Alert title="Booking for this trip has closed">
        <Link className="link" to="/">Search for another trip</Link>
      </Alert>
    );
  } else if (lost.length) {
    step = (
      <div>
        <Alert title={`${seatList(lost)} no longer available`}>
          <p>Nothing has been reserved. We’ve kept the contact details you entered.</p>
        </Alert>
        <Link className="button mt-5" to={seatsUrl}>
          {seats.length === 1 ? 'Choose another seat' : 'Choose other seats'}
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

  const layout = layouts[trip.layoutId];
  return (
    <div className="wrap max-w-[58rem] py-8 lg:py-10">
      <Link to={seatsUrl} className="link">Back to seat plan</Link>
      <div className="mt-6">
        <PassHeading title="Check your trip and reserve">
          <p>
            {seats.length === 1
              ? 'Your seat is not held until you reserve it.'
              : 'Your seats are not held until you reserve them.'}
          </p>
        </PassHeading>
      </div>
      <TripPass
        trip={trip}
        label="Agency"
        value={trip.agency.name}
        tag={<StatusTag status="draft" />}
        fields={[
          ['Class', trip.travelClass],
          ['Departure', formatDateTime(trip.departure)],
          [seats.length === 1 ? 'Seat' : 'Seats', describeSeats(layout, seats)],
          ['Pay by, if you reserve now', formatDateTime(paymentDeadline(trip.departure))],
        ]}
      >
        <MiniBus layout={layout} seats={planSeats} className="h-auto w-full max-w-52" />
        <div className="w-full">
          <h2 className="mb-3 text-lg">Price</h2>
          <PriceSummary seatCount={seats.length} {...price} />
        </div>
      </TripPass>
      <div className="card my-6 p-5 sm:p-8">{step}</div>
      <PassBanner icon={Wallet} title="Pay at the agency, not online">
        {trip.agency.paymentInstructions} If you don’t pay by the deadline,{' '}
        {seats.length === 1 ? 'your seat is' : 'your seats are'} released.
      </PassBanner>
    </div>
  );
}

export function Checkout() {
  useTitle('Checkout');
  const { tripId } = useParams();
  const [params] = useSearchParams();
  const { loading, user } = useSession();
  // Check the seats again whenever the traveler signs in or verifies their email.
  const key = loading ? null : `${tripId}:${user?.email}:${user?.verified}`;
  const trip = useLoad(key, () => api.getTrip(tripId));

  if (loading || trip.loading) {
    return <div className="wrap"><Loading>Checking your {seatWord(readPassengers(params))}</Loading></div>;
  }
  if (trip.error) {
    return (
      <div className="wrap">
        <LoadError error={trip.error} onRetry={trip.reload} heading="Checkout" />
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
          Choose your {seatWord(readPassengers(params))} first
        </h1>
        <p className="mt-2 mb-5">You need one seat for each passenger.</p>
        <Link
          className="button"
          to={`/trips/${tripId}/seats?passengers=${readPassengers(params)}`}
        >
          Choose {seatWord(readPassengers(params))}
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
