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

export function searchErrors({ from, to, date, passengers }, now = new Date()) {
  const errors = {};
  if (!from) errors.from = 'Choose where you leave from.';
  if (!to) errors.to = 'Choose where you are going.';
  else if (from === to) errors.to = 'Choose a different city from your departure.';
  if (!isValidDate(date)) errors.date = 'Choose a travel date.';
  else if (date < localDate(now)) errors.date = 'Choose today or a later date.';
  if (!isPassengerCount(passengers)) {
    errors.passengers = `Choose ${config.minPassengers} to ${config.maxPassengers} passengers.`;
  }
  return errors;
}

export const searchUrl = ({ from, to, date, passengers }) =>
  `/trips?${new URLSearchParams({ from, to, date, passengers: String(passengers) })}`;

export const dayParts = {
  morning: { label: 'Morning', hours: '05:00–11:59' },
  afternoon: { label: 'Afternoon', hours: '12:00–16:59' },
  evening: { label: 'Evening', hours: '17:00–20:59' },
  night: { label: 'Night', hours: '21:00–04:59' },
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
