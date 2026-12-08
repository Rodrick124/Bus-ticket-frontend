// Totals for the agency's analytics, from its bookings. Everything is counted by travel date.
import { holdsSeats } from './booking.js';
import { addDays, formatTime, localDate } from './time.js';
import { weekdayOf } from './fleet.js';

export const periods = { day: 14, week: 8, month: 6 };
const TOP = 5;

/** The first date of the day, week (from Monday) or month that holds a date. */
export function periodStart(date, unit) {
  if (unit === 'month') return `${date.slice(0, 7)}-01`;
  return unit === 'week' ? addDays(date, -((weekdayOf(date) + 6) % 7)) : date;
}

function shift(start, unit, steps) {
  if (unit !== 'month') return addDays(start, steps * (unit === 'week' ? 7 : 1));
  const [year, month] = start.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + steps, 1)).toISOString().slice(0, 10);
}

function ranked(items, keyOf) {
  const seats = new Map();
  for (const item of items) {
    seats.set(keyOf(item), (seats.get(keyOf(item)) ?? 0) + item.seats.length);
  }
  return [...seats]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, TOP);
}

/**
 * The latest periods, ending with the one that holds today or the last booked trip. Money is the
 * fares (`subtotal`), without the service fee.
 */
export function analyse(bookings, unit, now = new Date()) {
  const dated = bookings.map((booking) => ({
    ...booking, period: periodStart(localDate(booking.trip.departure), unit),
  }));
  const last = [periodStart(localDate(now), unit), ...dated.map((item) => item.period)].sort().at(-1);
  const rows = Array.from({ length: periods[unit] }, (_, index) => ({
    start: shift(last, unit, index + 1 - periods[unit]),
    paid: 0,
    due: 0,
    cancelled: 0,
    expired: 0,
  }));
  const byStart = new Map(rows.map((row) => [row.start, row]));
  const shown = dated.filter((item) => byStart.has(item.period));
  for (const {
    period, status, subtotal, tripCancelled,
  } of shown) {
    const row = byStart.get(period);
    if (status === 'paid') row.paid += subtotal;
    // Nothing can be paid on a cancelled trip until the passenger chooses another.
    else if (status === 'reserved') row.due += tripCancelled ? 0 : subtotal;
    else row[status] += 1;
  }
  const totals = Object.fromEntries(['paid', 'due', 'cancelled', 'expired']
    .map((key) => [key, rows.reduce((sum, row) => sum + row[key], 0)]));
  const sold = shown.filter((item) => holdsSeats(item.status));
  return {
    rows,
    totals,
    routes: ranked(sold, ({ trip }) => `${trip.from.name}|${trip.to.name}`),
    times: ranked(sold, ({ trip }) => formatTime(trip.departure)),
  };
}
