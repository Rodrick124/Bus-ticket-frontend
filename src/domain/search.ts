import { config } from '../config.js';
import { formatTime, isValidDate, localDate } from './time.js';

export const isPassengerCount = (count) =>
  Number.isInteger(count) && count >= config.minPassengers && count <= config.maxPassengers;

/** Use the minimum if the address has no passenger count, or one that is not allowed. */
export function readPassengers(params) {
  const count = Number(params.get('passengers'));
  return isPassengerCount(count) ? count : config.minPassengers;
}

export function readSearch(params) {
  return {
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    date: params.get('date') ?? '',
    passengers: Number(params.get('passengers') ?? config.minPassengers),
  };
}

/** Returns an error code for each invalid field. See domain/validation.js. */
export function searchErrors({ from, to, date, passengers }, now = new Date()) {
  const errors = {};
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

export const searchUrl = ({ from, to, date, passengers }) =>
  `/trips?${new URLSearchParams({ from, to, date, passengers: String(passengers) })}`;

export const dayParts = {
  morning: '05:00–11:59',
  afternoon: '12:00–16:59',
  evening: '17:00–20:59',
  night: '21:00–04:59',
};

/** The part of the day in Cameroon. Night continues past midnight. */
export function dayPartOf(iso) {
  const hour = Number(formatTime(iso).slice(0, 2));
  if (hour < 5 || hour >= 21) return 'night';
  if (hour < 12) return 'morning';
  return hour < 17 ? 'afternoon' : 'evening';
}

const sorters = {
  departure: (a, b) => a.departure.localeCompare(b.departure),
  price: (a, b) => a.seatPrice - b.seatPrice,
  duration: (a, b) => a.durationMinutes - b.durationMinutes,
};

/** Choices in one filter widen the results. An empty filter matches every trip. */
export function filterTrips(trips, {
  agency = [], travelClass = [], dayPart = [], maxPrice, sort,
}) {
  const matches = (choices, value) => choices.length === 0 || choices.includes(value);
  return trips
    .filter((trip) => matches(agency, trip.agency.id))
    .filter((trip) => matches(travelClass, trip.travelClass))
    .filter((trip) => matches(dayPart, dayPartOf(trip.departure)))
    .filter((trip) => !maxPrice || trip.seatPrice <= Number(maxPrice))
    .sort((a, b) => (sorters[sort] ?? sorters.departure)(a, b) || sorters.departure(a, b));
}

/** Only allow return paths inside this site. */
export function safeNext(path, fallback = '/bookings') {
  if (!path?.startsWith('/')) return fallback;
  try {
    const base = 'https://site.invalid';
    const url = new URL(path, base);
    return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : fallback;
  } catch {
    return fallback;
  }
}
