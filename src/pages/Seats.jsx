import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api/index.js';
import { SeatLegend, SeatPicker } from '../components/SeatPicker.jsx';
import { Alert, LoadError, Loading, TripTimes } from '../components/ui.jsx';
import {
  formatMoney, isOpenForBooking, plural, priceFor, seatList, seatWord,
} from '../domain/booking.js';
import { readPassengers, searchUrl } from '../domain/search.js';
import { localDate } from '../domain/time.js';
import { useLoad, useTitle } from '../hooks.js';

const readSeats = (params) => [...new Set((params.get('seats') ?? '').split(',').filter(Boolean))];

function SeatChoice({ trip, passengers }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [message, setMessage] = useState('');

  // State responds at once, so quick taps are never lost. The address is a copy.
  const [requested, setRequested] = useState(() => readSeats(params));
  const isFree = (id) => trip.seats.some((seat) => seat.id === id && seat.status === 'free');
  const selected = requested.filter(isFree).slice(0, passengers);
  const lost = requested.filter((id) => !isFree(id));

  const remaining = passengers - selected.length;
  const price = priceFor(trip.seatPrice, selected.length, trip.feeRate);

  function toggle(id) {
    let next;
    if (selected.includes(id)) next = selected.filter((seat) => seat !== id);
    else if (passengers === 1) next = [id];
    else if (remaining > 0) next = [...selected, id];
    else {
      setMessage(`You have already chosen ${plural(passengers, 'seat')}. Remove one to choose seat ${id}.`);
      return;
    }
    setMessage('');
    next.sort((a, b) => Number(a) - Number(b));
    setRequested(next);
    // Keep seats in the address, so they survive a reload or signing in.
    const address = { passengers: String(passengers) };
    if (next.length) address.seats = next.join(',');
    setParams(address, { replace: true });
  }

  function goToCheckout() {
    const query = new URLSearchParams({
      passengers: String(passengers), seats: selected.join(','),
    });
    navigate(`/trips/${trip.id}/checkout?${query}`);
  }

  const prompt = remaining > 0
    ? `Choose ${plural(remaining, selected.length ? 'more seat' : 'seat')}`
    : seatList(selected);

  return (
    <>
      <div className="wrap pb-8">
        {lost.length > 0 && (
          <div className="mb-6 max-w-2xl">
            <Alert title={`${seatList(lost)} no longer available`}>
              <p>Choose another seat to continue.</p>
            </Alert>
          </div>
        )}
        <div className="grid items-start gap-6 xl:grid-cols-[1fr_17rem]">
          <aside aria-label="Trip and seat guide" className="card grid gap-6 p-5 xl:order-last">
            <TripTimes trip={trip} />
            <SeatLegend />
          </aside>
          <div className="card flex justify-center p-2 py-5 sm:p-6">
            <SeatPicker trip={trip} selected={selected} onToggle={toggle} />
          </div>
        </div>
      </div>
      <div className="sticky bottom-0 border-t border-line bg-white">
        <div className="wrap flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3">
          <div>
            <p role="status">
              <span className="block text-lg font-semibold">{prompt}</span>
              {message && <span className="block font-medium text-alert">{message}</span>}
            </p>
            <p className="text-sm text-ink-soft">
              {selected.length > 0 && (
                <>
                  {formatMoney(price.total)}
                  {price.fee > 0 && `, including a ${formatMoney(price.fee)} service fee`}.{' '}
                </>
              )}
              {passengers === 1
                ? 'Your seat is held only after you reserve it.'
                : 'Your seats are held only after you reserve them.'}
            </p>
          </div>
          <button
            type="button"
            className="button w-full sm:w-auto"
            disabled={remaining > 0}
            onClick={goToCheckout}
          >
            Continue to checkout
          </button>
        </div>
      </div>
    </>
  );
}

export function Seats() {
  const { tripId } = useParams();
  const [params] = useSearchParams();
  const passengers = readPassengers(params);
  const heading = passengers === 1 ? 'Choose your seat' : `Choose ${passengers} seats`;
  useTitle(heading);
  const trip = useLoad(tripId, () => api.getTrip(tripId));

  if (trip.loading) return <div className="wrap"><Loading>Checking available seats</Loading></div>;
  if (trip.error) {
    return (
      <div className="wrap">
        <LoadError
          error={trip.error}
          onRetry={trip.reload}
          heading={heading}
          title={`Your ${seatWord(passengers)} options did not load`}
        />
      </div>
    );
  }

  const { from, to, agency, travelClass, departure } = trip.data;
  const backToTrips = searchUrl({
    from: from.id, to: to.id, date: localDate(departure), passengers,
  });
  return (
    <>
      <div className="wrap pt-8 pb-6">
        <Link to={backToTrips} className="link">Back to trips</Link>
        <h1 className="mt-5 text-2xl">
          {heading}
        </h1>
        <p className="mt-2 text-ink-soft">
          {from.name} to {to.name} with {agency.name}, {travelClass}
        </p>
      </div>
      {isOpenForBooking(departure)
        ? <SeatChoice trip={trip.data} passengers={passengers} />
        : (
          <div className="wrap max-w-2xl pb-10">
            <Alert title="Booking for this trip has closed">
              <p>Go back to find a later trip.</p>
            </Alert>
          </div>
        )}
    </>
  );
}
