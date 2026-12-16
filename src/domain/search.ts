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

export const searchUrl = ({ from, to, date, passengers }: Search) =>
  `/trips?${new URLSearchParams({ from, to, date, passengers: String(passengers) })}`;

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

export interface TripFilters {
  agency?: string[];
  travelClass?: string[];
  dayPart?: string[];
  maxPrice?: number | string;
  sort?: string;
}

/** Choices in one filter widen the results. An empty filter matches every trip. */
export function filterTrips<T extends Trip>(trips: T[], {
  agency = [], travelClass = [], dayPart = [], maxPrice, sort,
}: TripFilters): T[] {
  const matches = (choices: string[], value: string) =>
    choices.length === 0 || choices.includes(value);
  const byDeparture = sorters.departure!;
  const bySort = (sort && sorters[sort]) || byDeparture;
  return trips
    .filter((trip) => matches(agency, trip.agency.id))
    .filter((trip) => matches(travelClass, trip.travelClass))
    .filter((trip) => matches(dayPart, dayPartOf(trip.departure)))
    .filter((trip) => !maxPrice || trip.seatPrice <= Number(maxPrice))
    .sort((a, b) => bySort(a, b) || byDeparture(a, b));
}

/** Only allow return paths inside this site. */
export function safeNext(path: string | null | undefined, fallback = '/bookings') {
  if (!path?.startsWith('/')) return fallback;
  try {
    const base = 'https://site.invalid';
    const url = new URL(path, base);
    return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : fallback;
  } catch {
    return fallback;
  }
}
