import {
  Armchair, BusFront, Check, Luggage, PlugZap, Snowflake, Toilet, Tv, Wifi,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { layoutFor } from '../domain/layouts.ts';
import { seatsLeft as countFree, tripUrl } from '../domain/search.ts';
import { formatDuration, formatTime, localDate } from '../domain/time.ts';
import { useI18n } from '../state/language.tsx';
import { MiniBus } from './BusPlan.jsx';
import { DelayNote } from './common/DelayNote.tsx';

const FEW_SEATS = 5;

export const amenityIcons = {
  airConditioning: Snowflake,
  reclining: Armchair,
  charging: PlugZap,
  luggage: Luggage,
  wifi: Wifi,
  entertainment: Tv,
  toilet: Toilet,
};

/** The photo is decoration. If it is missing or fails to load, show a bus icon instead. */
function TripPhoto({ trip }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const isVip = trip.travelClass === 'vip';
  return (
    <div className="relative grid h-28 place-items-center bg-brand-pale sm:h-auto">
      {trip.photo && !failed
        ? (
          <img
            src={trip.photo}
            alt=""
            loading="lazy"
            className="absolute inset-0 size-full object-cover"
            onError={() => setFailed(true)}
          />
        )
        : <BusFront size={40} strokeWidth={1.5} className="text-brand-deep" aria-hidden="true" />}
      <span
        className={`absolute top-3 left-3 rounded-full px-3 py-1 text-sm font-semibold ${isVip ? 'bg-accent-deep text-white' : 'bg-white'}`}
      >
        {t(`tripClass.${trip.travelClass}`)}
      </span>
    </div>
  );
}

function Stop({ label, time, place, station, note, compact, className = '' }) {
  const { formatShortDay } = useI18n();
  return (
    <div className={className}>
      <dt className="sr-only">{label}</dt>
      <dd>
        <span
          className={`block font-semibold tracking-tight tabular-nums ${compact ? 'text-lg leading-tight' : 'text-xl'}`}
        >
          {formatTime(time)}
        </span>
        <span className="block text-sm">{place.name}</span>
        {station && <span className="block text-sm text-ink-soft">{station.name}</span>}
        <span className={`block text-sm ${note ? 'font-semibold' : 'text-ink-soft'}`}>
          {formatShortDay(time)}
          {note && <span className="block">{note}</span>}
        </span>
      </dd>
    </div>
  );
}

export function TripTimeline({ trip, compact = false }) {
  const { t } = useI18n();
  const isNextDay = localDate(trip.departure) !== localDate(trip.arrival);
  const times = (
    <dl className="grid grid-cols-[auto_1fr_auto] items-start gap-3 sm:gap-4">
      <Stop
        label={t('trip.leaves')}
        time={trip.departure}
        place={trip.from}
        station={trip.boarding}
        compact={compact}
      />
      <div className="text-center">
        <dt className="sr-only">{t('trip.duration')}</dt>
        <dd className="text-sm whitespace-nowrap text-ink-soft">{formatDuration(trip.durationMinutes)}</dd>
        <dd aria-hidden="true" className="mt-1 flex items-center">
          <span className="size-2 flex-none rounded-full border border-control" />
          <span className="h-px flex-1 bg-control" />
          <span className="size-2 flex-none rounded-full bg-brand" />
        </dd>
      </div>
      <Stop
        label={t('trip.arrives')}
        time={trip.arrival}
        place={trip.to}
        station={trip.dropping}
        note={isNextDay ? t('format.nextDay') : ''}
        compact={compact}
        className="text-right"
      />
    </dl>
  );
  return <>{times}<DelayNote trip={trip} className="mt-2" /></>;
}

/** The price of a seat, or the lowest one when seats have different prices. */
export function SeatPrice({ trip }) {
  const { t, formatMoney } = useI18n();
  const price = formatMoney(trip.seatPrice);
  return trip.pricesVary ? t('home.fromPrice', { price }) : price;
}

export function TripCard({ trip, passengers }) {
  const { t } = useI18n();
  const seatsLeft = countFree(trip);
  const isLow = seatsLeft <= FEW_SEATS;
  const className = t(`tripClass.${trip.travelClass}`);
  const label = {
    agency: trip.agency.name, class: className, time: formatTime(trip.departure),
  };

  return (
    <li className="card grid overflow-hidden sm:grid-cols-[9rem_1fr] xl:grid-cols-[11rem_1fr]">
      <TripPhoto trip={trip} />
      <div className="grid gap-3 p-4 md:grid-cols-[1fr_11rem] md:gap-5">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 className="text-lg leading-tight">{trip.agency.name}</h2>
            <p className="text-sm text-ink-soft">
              {trip.seats
                ? t('trips.coach', { count: trip.seats.length, class: className })
                : t('trips.coachClass', { class: className })}
              {trip.busName && ` · ${trip.busName}`}
            </p>
          </div>
          <TripTimeline trip={trip} compact />
          {trip.amenities.length > 0 && (
            <ul className="mt-auto flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-2 text-sm text-ink-soft">
              {trip.amenities.map((name) => {
                const Icon = amenityIcons[name] ?? Check;
                return (
                  <li key={name} className="flex items-center gap-1.5">
                    <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                    {t(`amenities.${name}`)}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="flex flex-col gap-2 border-t border-line pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-5">
          <div className="flex items-start justify-between gap-4 md:flex-col md:gap-1">
            <div>
              <p className="text-xl font-semibold tracking-tight whitespace-nowrap tabular-nums">
                <SeatPrice trip={trip} />
              </p>
              <p className="text-sm text-ink-soft">
                {trip.feeRate > 0 ? t('trips.perSeatPlusFee') : t('trips.perSeat')}
              </p>
            </div>
            <div>
              {trip.seats && (
                <MiniBus
                  layout={layoutFor(trip)}
                  seats={trip.seats}
                  className="h-7 w-auto max-w-full"
                />
              )}
              <p className={`mt-1 text-sm font-semibold ${isLow ? 'text-alert' : 'text-brand-deep'}`}>
                {t(isLow ? 'trips.fewSeatsLeft' : 'trips.seatsLeft', { count: seatsLeft })}
              </p>
            </div>
          </div>
          <Link
            className="button mt-auto min-h-11 w-full px-3 py-2"
            to={tripUrl(trip, '/seats', { passengers })}
            aria-label={t('trips.chooseLabel', { count: passengers, ...label })}
          >
            {t('seat.choose', { count: passengers })}
          </Link>
          <Link
            className="link min-h-9 self-center px-2 py-1.5 text-sm"
            to={tripUrl(trip, '', { passengers })}
            aria-label={t('trips.detailsLabel', label)}
          >
            {t('trips.details')}
          </Link>
        </div>
      </div>
    </li>
  );
}
