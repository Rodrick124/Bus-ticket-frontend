// Totals for the operator's analytics, from its bookings. Everything is counted by travel date.
import type { Booking, IsoTime, LocalDate } from '../types/domain.ts';
import { holdsSeats } from './booking.ts';
import { weekdayOf } from './fleet.ts';
import { addDays, formatTime, localDate } from './time.ts';

export const periods = { day: 14, week: 8, month: 6 };
export type PeriodUnit = keyof typeof periods;
const TOP = 5;

/** The first date of the day, week (from Monday) or month that holds a date. */
export function periodStart(date: LocalDate, unit: PeriodUnit): LocalDate {
  if (unit === 'month') return `${date.slice(0, 7)}-01`;
  return unit === 'week' ? addDays(date, -((weekdayOf(date) + 6) % 7)) : date;
}

/** The start of the period some steps later, or earlier. */
export function shift(start: LocalDate, unit: PeriodUnit, steps: number): LocalDate {
  if (unit !== 'month') return addDays(start, steps * (unit === 'week' ? 7 : 1));
  const [year = 0, month = 1] = start.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + steps, 1)).toISOString().slice(0, 10);
}

/** The most booked keys, with their seat counts. */
function ranked<T extends Pick<Booking, 'seats'>>(items: T[], keyOf: (item: T) => string) {
  const seats = new Map<string, number>();
  for (const item of items) {
    seats.set(keyOf(item), (seats.get(keyOf(item)) ?? 0) + item.seats.length);
  }
  return [...seats]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, TOP);
}

export interface PeriodRow {
  start: LocalDate;
  paid: number;
  due: number;
  cancelled: number;
  expired: number;
}

type Totals = Omit<PeriodRow, 'start'>;

/**
 * The latest periods, ending with the one that holds today or the last booked trip. Money is the
 * fares (`subtotal`), without the service fee.
 */
export function analyse(bookings: Booking[], unit: PeriodUnit, now: Date | IsoTime = new Date()) {
  const dated = bookings.map((booking) => ({
    ...booking, period: periodStart(localDate(booking.trip.departure), unit),
  }));
  const last = [periodStart(localDate(now), unit), ...dated.map((item) => item.period)].sort().at(-1)!;
  const rows: PeriodRow[] = Array.from({ length: periods[unit] }, (_, index) => ({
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
    const row = byStart.get(period)!;
    if (status === 'paid') row.paid += subtotal;
    // Nothing can be paid on a cancelled trip until the passenger chooses another.
    else if (status === 'reserved') row.due += tripCancelled ? 0 : subtotal;
    else row[status] += 1;
  }
  const keys = ['paid', 'due', 'cancelled', 'expired'] as const;
  const totals = Object.fromEntries(keys
    .map((key) => [key, rows.reduce((sum, row) => sum + row[key], 0)])) as Totals;
  const sold = shown.filter((item) => holdsSeats(item.status));
  return {
    rows,
    totals,
    routes: ranked(sold, ({ trip }) => `${trip.from.name}|${trip.to.name}`),
    times: ranked(sold, ({ trip }) => formatTime(trip.departure)),
    agencies: ranked(sold, ({ trip }) => trip.agency.name),
  };
}

export interface FeeReceipt {
  agencyId: string;
  /** YYYY-MM */
  month: string;
  amount: number;
}

export interface FeeRow {
  agencyId: string;
  month: string;
  owed: number;
  received: number;
  outstanding: number;
}

/**
 * The service fee each operator owes TranspoHub, by month of payment. Only bookings that are still
 * paid count, so a refund removes the fee. `receipts` are the fees already received.
 */
export function feeLedger(bookings: Booking[], receipts: FeeReceipt[] = []): FeeRow[] {
  const rows = new Map<string, Omit<FeeRow, 'outstanding'>>();
  const rowFor = (agencyId: string, month: string) => {
    const key = `${month} ${agencyId}`;
    if (!rows.has(key)) {
      rows.set(key, {
        agencyId, month, owed: 0, received: 0,
      });
    }
    return rows.get(key)!;
  };
  for (const {
    status, paidAt, fee, trip,
  } of bookings) {
    if (status === 'paid' && paidAt) rowFor(trip.agency.id, localDate(paidAt).slice(0, 7)).owed += fee;
  }
  for (const { agencyId, month, amount } of receipts) rowFor(agencyId, month).received += amount;
  return [...rows.keys()].sort().map((key) => {
    const row = rows.get(key)!;
    return { ...row, outstanding: row.owed - row.received };
  });
}
