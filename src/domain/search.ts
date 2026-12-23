import { config } from '../config.ts';
import type { IsoTime, Search, Trip } from '../types/domain.ts';
import { formatTime, isValidDate, localDate } from './time.ts';

export const isPassengerCount = (count: number) =>
  Number.isInteger(count) && count >= config.minPassengers && count <= config.maxPassengers;

/** Use the minimum if the address has no passenger count, or one that is not allowed. */
export function readPassengers(params: URLSearchParams) {
  const count = Number(params.get('passengers'));
  return isPassengerCount(count) ? count : config.minPassengers;
}

export function readSearch(params: URLSearchParams): Search {
  return {
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    date: params.get('date') ?? '',
    passengers: Number(params.get('passengers') ?? config.minPassengers),
  };
}

/** Returns an error code for each invalid field. See domain/validation.ts. */
export function searchErrors({ from, to, date, passengers }: Search, now: Date | IsoTime = new Date()) {
  const errors: Partial<Record<keyof Search, string>> = {};
  if (!from) errors.from = 'from';
  if (!to) errors.to = 'to';
  else if (from === to) errors.to = 'sameCity';
  if (!isValidDate(date)) errors.date = 'date';
  else if (date < localDate(now)) errors.date = 'pastDate';
  if (!isPassengerCount(passengers)) {
    errors.passengers = 'passengers';
  }
  return errors;
}

/** A city's ID from its name: "Ngaoundéré" becomes "ngaoundere", as in the sample data. */
export const placeId = (name: string) => name
  .normalize('NFD')
  .replace(/\p{Diacritic}/gu, '')
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');

export const searchUrl = ({ from, to, date, passengers }: Search) =>
  `/trips?${new URLSearchParams({ from, to, date, passengers: String(passengers) })}`;

/**
 * The address of a trip's page. It carries the cities, because a bus can stop on the way and the
 * price, times and free seats depend on where the passenger gets on and off.
 */
export function tripUrl(
  { id, from, to }: Pick<Trip, 'id' | 'from' | 'to'>,
  page: '' | '/seats' | '/checkout' = '',
  query: Record<string, string | number> = {},
) {
  const params = new URLSearchParams({ from: from.id, to: to.id });
  for (const [name, value] of Object.entries(query)) params.set(name, String(value));
  return `/trips/${id}${page}?${params}`;
}

export const dayParts = {
  morning: '05:00–11:59',
  afternoon: '12:00–16:59',
  evening: '17:00–20:59',
  night: '21:00–04:59',
};

export type DayPart = keyof typeof dayParts;

/** The part of the day in Cameroon. Night continues past midnight. */
export function dayPartOf(iso: IsoTime): DayPart {
  const hour = Number(formatTime(iso).slice(0, 2));
  if (hour < 5 || hour >= 21) return 'night';
  if (hour < 12) return 'morning';
  return hour < 17 ? 'afternoon' : 'evening';
}

type Sorter = (a: Trip, b: Trip) => number;

const sorters: Record<string, Sorter> = {
  departure: (a, b) => a.departure.localeCompare(b.departure),
  price: (a, b) => a.seatPrice - b.seatPrice,
  duration: (a, b) => a.durationMinutes - b.durationMinutes,
};

/** Free seats left on a trip. */
export const seatsLeft = (trip: Trip) => (trip.seats
  ? trip.seats.filter((seat) => seat.status === 'free').length
  : trip.freeSeats ?? 0);

/** Choices for the "free seats" filter. */
export const seatMinimums = [5, 10, 20];

/**
 * "Recommended" puts good value first: each trip gets its place in the price order plus its place
 * in the duration order, and the lowest total wins. Departure time settles a tie.
 */
function recommendedOrder(trips: Trip[]): Sorter {
  const placeIn = (sorter: Sorter) => {
    const order = [...trips].sort(sorter);
    return new Map(trips.map((trip) => [trip, order.findIndex((item) => sorter(item, trip) === 0)]));
  };
  const byPrice = placeIn(sorters.price!);
  const byDuration = placeIn(sorters.duration!);
  const score = (trip: Trip) => byPrice.get(trip)! + byDuration.get(trip)!;
  return (a, b) => score(a) - score(b);
}

export interface TripFilters {
  agency?: string[];
  travelClass?: string[];
  dayPart?: string[];
  arrivalPart?: string[];
  station?: string[];
  minSeats?: number | string;
  maxPrice?: number | string;
  sort?: string;
}

/** Choices in one filter widen the results. An empty filter matches every trip. */
export function filterTrips<T extends Trip>(trips: T[], {
  agency = [], travelClass = [], dayPart = [], arrivalPart = [], station = [], minSeats, maxPrice,
  sort,
}: TripFilters): T[] {
  const matches = (choices: string[], value: string | undefined) =>
    choices.length === 0 || (value !== undefined && choices.includes(value));
  const byDeparture = sorters.departure!;
  const shown = trips
    .filter((trip) => matches(agency, trip.agency.id))
    .filter((trip) => matches(travelClass, trip.travelClass))
    .filter((trip) => matches(dayPart, dayPartOf(trip.departure)))
    .filter((trip) => matches(arrivalPart, dayPartOf(trip.arrival)))
    .filter((trip) => matches(station, trip.boarding?.id))
    .filter((trip) => !Number(minSeats) || seatsLeft(trip) >= Number(minSeats))
    .filter((trip) => !maxPrice || trip.seatPrice <= Number(maxPrice));
  const bySort = sort === 'recommended'
    ? recommendedOrder(shown)
    : (sort && sorters[sort]) || byDeparture;
  return shown.sort((a, b) => bySort(a, b) || byDeparture(a, b));
}

/** Only allow return paths inside this site. */
export function safeNext(path: string | null | undefined, fallback = '/passenger/dashboard') {
  if (!path?.startsWith('/')) return fallback;
  try {
    const base = 'https://site.invalid';
    const url = new URL(path, base);
    return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : fallback;
  } catch {
    return fallback;
  }
}
