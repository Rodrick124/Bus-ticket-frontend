import { useState } from 'react';
import { api } from '../api/index.js';
import { useAction, useLoad } from '../hooks.js';
import { useI18n } from '../state/language.jsx';
import { SeatLegend, SeatPicker } from './SeatPicker.jsx';
import { ErrorAlert, Field, LoadError, Loading } from './ui.jsx';

/** The traveler's choice after an agency cancels a trip: another trip, or the money back. */
export function CancelledTrip({ booking, onChange }) {
  const {
    t, formatDateTime, formatMoney, seatMessage,
  } = useI18n();
  const { reference } = booking;
  const paid = booking.status === 'paid';
  const [tripId, setTripId] = useState('');
  const [seats, setSeats] = useState([]);
  const [confirming, setConfirming] = useState(false);
  const trips = useLoad(`replacements-${reference}`, () => api.listReplacementTrips(reference));
  const moving = useAction(async () => {
    onChange(await api.chooseReplacement(reference, { tripId, seats }));
  });
  const refunding = useAction(async () => onChange(await api.refundCancelledTrip(reference)));
  const trip = trips.data?.find((item) => item.id === tripId);

  return (
    <section className="card my-6 grid grid-cols-[minmax(0,1fr)] gap-4 p-5 sm:p-8" aria-labelledby="choice-title">
      <h2 id="choice-title" className="text-xl">{t('booking.chooseTitle')}</h2>
      <p>{t('booking.chooseText', { total: formatMoney(booking.total) })}</p>
      {trips.loading && <Loading />}
      {trips.error && <LoadError error={trips.error} onRetry={trips.reload} />}
      {trips.data?.length === 0 && <p className="font-semibold">{t('booking.noReplacement')}</p>}
      {trips.data?.length > 0 && (
        <Field
          as="select"
          label={t('booking.newTrip')}
          value={tripId}
          onChange={(event) => {
            setTripId(event.target.value);
            setSeats([]);
          }}
        >
          <option value="">{t('agency.chooseTrip')}</option>
          {trips.data.map((item) => (
            <option key={item.id} value={item.id}>
              {`${formatDateTime(item.departure)} · ${t(`tripClass.${item.travelClass}`)}`}
            </option>
          ))}
        </Field>
      )}
      {trip && (
        <>
          <SeatLegend />
          <div className="max-w-full overflow-x-auto p-1 max-sm:[&_.bus]:[--gap:0.25rem] max-sm:[&_.bus]:[--seat:2rem]">
            <SeatPicker
              key={trip.id}
              trip={trip}
              selected={seats}
              onToggle={(id) => setSeats(seats.includes(id)
                ? seats.filter((seat) => seat !== id)
                : [...seats, id].slice(-booking.seats.length))}
            />
          </div>
          <p role="status">{seats.length > 0 && seatMessage('seat.list', seats)}</p>
          {moving.error && <ErrorAlert error={moving.error} title={t('agency.changeFailed')} />}
          <button
            type="button"
            className="button justify-self-start"
            disabled={moving.busy || seats.length !== booking.seats.length}
            onClick={moving.run}
          >
            {t('booking.takeTrip', { count: booking.seats.length })}
          </button>
        </>
      )}
      {confirming && (
        <p role="status" className="font-semibold">
          {paid ? t('booking.refundConfirm') : t('agency.confirmCancel')}
        </p>
      )}
      {refunding.error && <ErrorAlert error={refunding.error} title={t('agency.changeFailed')} />}
      <button
        type="button"
        className="button button-quiet justify-self-start"
        disabled={refunding.busy}
        onClick={() => {
          if (confirming) refunding.run();
          setConfirming(!confirming);
        }}
      >
        {confirming ? t('agency.yesCancel') : paid ? t('booking.askRefund') : t('booking.cancel')}
      </button>
    </section>
  );
}
