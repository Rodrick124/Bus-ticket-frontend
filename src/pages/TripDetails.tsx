import { Check, MapPin } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api } from '../api/index.js';
import { MiniBus } from '../components/BusPlan.jsx';
import { amenityIcons, TripTimeline } from '../components/TripCard.jsx';
import { Alert, LoadError, Loading } from '../components/ui.jsx';
import { isOpenForBooking } from '../domain/booking.ts';
import { layoutFor } from '../domain/layouts.ts';
import { tripUpdates } from '../domain/liveUpdates.ts';
import { readPassengers, searchUrl, seatsLeft } from '../domain/search.ts';
import { localDate } from '../domain/time.ts';
import { useLoad, useTitle } from '../hooks.js';
import { useI18n } from '../state/language.tsx';
import type { Trip } from '../types/domain.ts';
import { usePolicyTimes } from './Info.jsx';

function Section({ title, children }: { title: string, children: ReactNode }) {
  return (
    <section className="card p-5 sm:p-6">
      <h2 className="mb-3 text-xl">{title}</h2>
      {children}
    </section>
  );
}

function Detail({ label, children }: { label: string, children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}

function Details({ trip, passengers }: { trip: Trip, passengers: number }) {
  const { t, formatMoney } = useI18n();
  const times = usePolicyTimes();
  const free = seatsLeft(trip);
  const open = isOpenForBooking(trip.departure);
  const icons = amenityIcons as Record<string, typeof Check>;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="grid gap-6">
        <Section title={t('tripDetails.journey')}>
          <TripTimeline trip={trip} />
          <dl className="mt-5 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
            <Detail label={t('tripDetails.boarding')}>
              <span className="flex items-center gap-2">
                <MapPin size={16} className="flex-none text-brand-deep" aria-hidden="true" />
                {trip.boarding?.name ?? trip.from.name}
              </span>
            </Detail>
            <Detail label={t('tripDetails.dropping')}>
              <span className="flex items-center gap-2">
                <MapPin size={16} className="flex-none text-brand-deep" aria-hidden="true" />
                {trip.dropping?.name ?? trip.to.name}
              </span>
            </Detail>
          </dl>
        </Section>
        <Section title={t('tripDetails.bus')}>
          <dl className="grid gap-4 sm:grid-cols-3">
            <Detail label={t('trip.agency')}>
              <Link className="link" to={`/operators/${trip.agency.id}`}>{trip.agency.name}</Link>
            </Detail>
            <Detail label={t('trip.class')}>{t(`tripClass.${trip.travelClass}`)}</Detail>
            {trip.busName && <Detail label={t('tripDetails.busName')}>{trip.busName}</Detail>}
          </dl>
          {trip.amenities.length > 0 && (
            <>
              <h3 className="mt-5 mb-2 text-base">{t('tripDetails.amenities')}</h3>
              <ul className="flex flex-wrap gap-x-5 gap-y-2 text-ink-soft">
                {trip.amenities.map((name) => {
                  const Icon = icons[name] ?? Check;
                  return (
                    <li key={name} className="flex items-center gap-1.5">
                      <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
                      {t(`amenities.${name}`)}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Section>
        <Section title={t('tripDetails.policy')}>
          <div className="grid max-w-[65ch] gap-3 text-ink-soft">
            <p>{t('help.cancelAnswer', times)}</p>
            <p>{t('help.changeAnswer', times)}</p>
            <p>{t('help.payAnswer', times)}</p>
          </div>
          <Link className="link mt-3 inline-block" to="/help">{t('tripDetails.moreHelp')}</Link>
        </Section>
      </div>
      <aside className="card grid gap-4 p-5 sm:p-6 lg:sticky lg:top-4" aria-label={t('tripDetails.summary')}>
        <div>
          <p className="text-2xl font-semibold tracking-tight tabular-nums">
            {formatMoney(trip.seatPrice)}
          </p>
          <p className="text-sm text-ink-soft">
            {trip.feeRate > 0 ? t('trips.perSeatPlusFee') : t('trips.perSeat')}
          </p>
        </div>
        <div>
          <MiniBus layout={layoutFor(trip)} seats={trip.seats} className="h-8 w-auto max-w-full" />
          <p className="mt-1 font-semibold text-brand-deep">
            {t('trips.seatsLeft', { count: free })}
          </p>
        </div>
        {open && free >= passengers
          ? (
            <Link className="button button-accent" to={`/trips/${trip.id}/seats?passengers=${passengers}`}>
              {t('seat.choose', { count: passengers })}
            </Link>
          )
          : (
            <Alert title={t(open ? 'tripDetails.notEnoughSeats' : 'common.bookingClosed')}>
              <p>{t(open ? 'tripDetails.notEnoughSeatsText' : 'seats.closedText', { count: passengers })}</p>
            </Alert>
          )}
      </aside>
    </div>
  );
}

export function TripDetails() {
  const { t } = useI18n();
  const { tripId = '' } = useParams();
  const [params] = useSearchParams();
  const passengers = readPassengers(params);
  const heading = t('tripDetails.title');
  const trip = useLoad(tripId, () => api.getTrip!(tripId), {
    refresh: true, live: tripUpdates(tripId),
  });
  const data = trip.data as Trip | undefined;
  useTitle(data ? t('trip.route', { from: data.from.name, to: data.to.name }) : heading);

  if (trip.loading && !data) {
    return <div className="wrap"><Loading>{t('seats.loading')}</Loading></div>;
  }
  if (trip.error || !data) {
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

  const backToTrips = searchUrl({
    from: data.from.id, to: data.to.id, date: localDate(data.departure), passengers,
  });
  return (
    <div className="wrap py-8 lg:py-10">
      <Link to={backToTrips} className="link">{t('seats.backToTrips')}</Link>
      <h1 className="mt-5 text-2xl">
        {t('trip.route', { from: data.from.name, to: data.to.name })}
      </h1>
      <p className="mt-2 mb-6 text-ink-soft">
        {t('trip.routeWith', {
          from: data.from.name,
          to: data.to.name,
          agency: data.agency.name,
          class: t(`tripClass.${data.travelClass}`),
        })}
      </p>
      <Details trip={data} passengers={passengers} />
    </div>
  );
}
