import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api/index.js';
import { SeatLegend, SeatPicker } from '../components/SeatPicker.jsx';
import { Alert, LoadError, Loading, TripTimes } from '../components/ui.jsx';
import { isOpenForBooking, priceFor } from '../domain/booking.ts';
import { tripUpdates } from '../domain/liveUpdates.ts';
import { readPassengers, searchUrl } from '../domain/search.ts';
import { localDate } from '../domain/time.ts';
import { BookingSteps } from '../components/BookingSteps.tsx';
import { config } from '../config.ts';
import { useAction, useLoad, useTitle } from '../hooks.js';
import { useI18n } from '../state/language.tsx';

const readSeats = (params) => [...new Set((params.get('seats') ?? '').split(',').filter(Boolean))];

function SeatChoice({ trip, passengers, onSeatsTaken }) {
  const { t, formatMoney, seatMessage } = useI18n();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [extraSeat, setExtraSeat] = useState(null);
  const holding = useAction(async () => {
    try {
      const hold = await api.holdSeats({
        tripId: trip.id, seats: selected, replace: params.get('hold'),
      });
      const query = new URLSearchParams({
        passengers: String(passengers), seats: selected.join(','), hold: hold.holdId,
      });
      navigate(`/trips/${trip.id}/checkout?${query}`);
    } catch (error) {
      // Someone else took or held a seat first. Show the plan as it is now.
      if (error.code === 'SEATS_TAKEN') onSeatsTaken();
      else throw error;
    }
  });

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
      setExtraSeat(id);
      return;
    }
    setExtraSeat(null);
    next.sort((a, b) => Number(a) - Number(b));
    setRequested(next);
    // Keep seats in the address, so they survive a reload or signing in.
    const address = { passengers: String(passengers) };
    if (next.length) address.seats = next.join(',');
    if (params.get('hold')) address.hold = params.get('hold');
    setParams(address, { replace: true });
  }


  const prompt = remaining > 0
    ? t(selected.length ? 'seats.chooseMore' : 'seats.chooseCount', { count: remaining })
    : seatMessage('seat.list', selected);
  const total = { total: formatMoney(price.total), fee: formatMoney(price.fee) };

  return (
    <>
      <div className="wrap pb-8">
        {lost.length > 0 && (
          <div className="mb-6 max-w-2xl">
            <Alert title={seatMessage('seat.unavailable', lost)}>
              <p>{t('seats.chooseAnother')}</p>
            </Alert>
          </div>
        )}
        <div className="grid items-start gap-6 xl:grid-cols-[1fr_17rem]">
          <aside aria-label={t('seats.guide')} className="card grid gap-6 p-5 xl:order-last">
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
              {extraSeat && (
                <span className="block font-medium text-alert">
                  {t('seats.tooMany', { count: passengers, id: extraSeat })}
                </span>
              )}
            </p>
            <p className="text-sm text-ink-soft">
              {selected.length > 0
                && `${t(price.fee > 0 ? 'seats.totalWithFee' : 'seats.total', total)} `}
              {t('seats.holdNote', { count: passengers, minutes: config.seatHoldMinutes })}
            </p>
            {holding.error && (
              <p role="alert" className="mt-1 font-semibold text-alert">{t('seats.holdFailed')}</p>
            )}
          </div>
          <button
            type="button"
            className="button w-full sm:w-auto"
            disabled={remaining > 0 || holding.busy}
            onClick={() => holding.run()}
          >
            {holding.busy ? t('seats.holding') : t('seats.continue')}
          </button>
        </div>
      </div>
    </>
  );
}

export function Seats() {
  const { t } = useI18n();
  const { tripId } = useParams();
  const [params] = useSearchParams();
  const passengers = readPassengers(params);
  const heading = t('seats.title', { count: passengers });
  useTitle(heading);
  const holdId = params.get('hold');
  // The passenger's own hold, if they came back from checkout, still counts as free for them.
  const trip = useLoad(tripId, () => api.getTrip(tripId, { holdId }), {
    refresh: true, live: tripUpdates(tripId),
  });

  if (trip.loading) {
    return <div className="wrap"><Loading>{t('seats.loading')}</Loading></div>;
  }
  if (trip.error) {
    return (
      <div className="wrap">
        <LoadError
          error={trip.error}
          onRetry={trip.reload}
          heading={heading}
          title={t('seats.failed')}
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
        <div className="mb-5"><BookingSteps current="seats" /></div>
        <Link to={backToTrips} className="link">{t('seats.backToTrips')}</Link>
        <h1 className="mt-5 text-2xl">
          {heading}
        </h1>
        <p className="mt-2 text-ink-soft">
          {t('trip.routeWith', {
            from: from.name,
            to: to.name,
            agency: agency.name,
            class: t(`tripClass.${travelClass}`),
          })}
        </p>
      </div>
      {isOpenForBooking(departure)
        ? <SeatChoice trip={trip.data} passengers={passengers} onSeatsTaken={trip.reload} />
        : (
          <div className="wrap max-w-2xl pb-10">
            <Alert title={t('common.bookingClosed')}>
              <p>{t('seats.closedText')}</p>
            </Alert>
          </div>
        )}
    </>
  );
}
