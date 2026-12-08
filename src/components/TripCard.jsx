import {
  Armchair, BusFront, Check, Luggage, PlugZap, Snowflake,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { layouts } from '../domain/layouts.js';
import { formatDuration, formatTime, localDate } from '../domain/time.js';
import { useI18n } from '../state/language.jsx';
import { MiniBus } from './BusPlan.jsx';

const FEW_SEATS = 5;

const amenityIcons = {
  airConditioning: Snowflake,
  reclining: Armchair,
  charging: PlugZap,
  luggage: Luggage,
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

function Stop({ label, time, place, note, compact, className = '' }) {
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
  return (
    <dl className="grid grid-cols-[auto_1fr_auto] items-start gap-3 sm:gap-4">
      <Stop
        label={t('trip.leaves')}
        time={trip.departure}
        place={trip.from}
        compact={compact}
      />
      <div className="text-center">
        <dt className="sr-only">{t('trip.duration')}</dt>
        <dd className="text-sm text-ink-soft">{formatDuration(trip.durationMinutes)}</dd>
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
        note={isNextDay ? t('format.nextDay') : ''}
        compact={compact}
        className="text-right"
      />
    </dl>
  );
}

export function TripCard({ trip, passengers }) {
  const { t, formatMoney } = useI18n();
  const seatsLeft = trip.seats.filter((seat) => seat.status === 'free').length;
  const isLow = seatsLeft <= FEW_SEATS;
  const className = t(`tripClass.${trip.travelClass}`);

  return (
    <li className="card grid overflow-hidden sm:grid-cols-[9rem_1fr] xl:grid-cols-[11rem_1fr]">
      <TripPhoto trip={trip} />
      <div className="grid gap-3 p-4 md:grid-cols-[1fr_11rem] md:gap-5">
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 className="text-lg leading-tight">{trip.agency.name}</h2>
            <p className="text-sm text-ink-soft">
              {t('trips.coach', { count: trip.seats.length, class: className })}
            </p>
          </div>
          <TripTimeline trip={trip} compact />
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
        </div>
        <div className="flex flex-col gap-2 border-t border-line pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-5">
          <div className="flex items-start justify-between gap-4 md:flex-col md:gap-1">
            <div>
              <p className="text-xl font-semibold tracking-tight whitespace-nowrap tabular-nums">
                {formatMoney(trip.seatPrice)}
              </p>
              <p className="text-sm text-ink-soft">
                {trip.feeRate > 0 ? t('trips.perSeatPlusFee') : t('trips.perSeat')}
              </p>
            </div>
            <div>
              <MiniBus
                layout={layouts[trip.layoutId]}
                seats={trip.seats}
                className="h-7 w-auto max-w-full"
              />
              <p className={`mt-1 text-sm font-semibold ${isLow ? 'text-alert' : 'text-brand-deep'}`}>
                {t(isLow ? 'trips.fewSeatsLeft' : 'trips.seatsLeft', { count: seatsLeft })}
              </p>
            </div>
          </div>
          <Link
            className="button mt-auto min-h-11 w-full px-3 py-2"
            to={`/trips/${trip.id}/seats?passengers=${passengers}`}
            aria-label={t('trips.chooseLabel', {
              count: passengers,
              agency: trip.agency.name,
              class: className,
              time: formatTime(trip.departure),
            })}
          >
            {t('seat.choose', { count: passengers })}
          </Link>
        </div>
      </div>
    </li>
  );
}
