import { config } from '../config.ts';
import type {
  Booking, BookingStatus, IsoTime, Price, Trip,
} from '../types/domain.ts';
import { addHours, localDate } from './time.ts';

type Now = Date | IsoTime;

export function priceFor(seatPrice: number, seatCount: number, feeRate: number): Price {
  const subtotal = seatPrice * seatCount;
  const fee = Math.round(subtotal * feeRate);
  return { subtotal, fee, total: subtotal + fee };
}

export const isOpenForBooking = (departure: IsoTime, now: Now = new Date()) =>
  new Date(now) < new Date(addHours(departure, -config.bookingCutoffHours));

/** The end of the payment window or the cut-off before departure, whichever is earlier. */
export function paymentDeadline(departure: IsoTime, now: Now = new Date()): IsoTime {
  const windowEnd = addHours(now, config.paymentWindowHours);
  const cutoff = addHours(departure, -config.paymentCutoffHours);
  return windowEnd < cutoff ? windowEnd : cutoff;
}

export const holdsSeats = (status: BookingStatus) => status === 'reserved' || status === 'paid';

/** Whole seconds until a seat hold runs out, never below 0. */
export const secondsLeft = (expiresAt: IsoTime, now: Now = new Date()) =>
  Math.max(0, Math.ceil((new Date(expiresAt).getTime() - new Date(now).getTime()) / 1000));

/** A paid booking on a trip that still runs is a ticket. Anything else is not proof of travel. */
export const isTicket = (booking: Booking) => booking.status === 'paid' && !booking.tripCancelled;

/** Online payment is open while the reservation waits for payment and its deadline has not passed. */
export const canPayOnline = (booking: Booking, now: Now = new Date()) =>
  booking.status === 'reserved' && !booking.tripCancelled && !isOverdue(booking, now);

export const isMobileMoney = (method: string) => method === 'mtn' || method === 'orange';

export const canTravelerCancel = (booking: Booking, now: Now = new Date()) =>
  booking.status === 'reserved' && new Date(now) < new Date(booking.trip.departure);

export const isOverdue = (booking: Booking, now: Now = new Date()) =>
  booking.status === 'reserved' && !booking.tripCancelled && Boolean(booking.paymentDeadline)
  && new Date(now) >= new Date(booking.paymentDeadline!);

export interface BookingGroups<T> {
  upcoming: T[];
  past: T[];
  cancelled: T[];
  expired: T[];
}

export function groupBookings<T extends Booking>(bookings: T[], now: Now = new Date()) {
  const groups: BookingGroups<T> = {
    upcoming: [], past: [], cancelled: [], expired: [],
  };
  for (const booking of bookings) {
    if (booking.status === 'cancelled' || booking.status === 'expired') {
      groups[booking.status].push(booking);
    } else if (new Date(booking.trip.departure) <= new Date(now)) groups.past.push(booking);
    else groups.upcoming.push(booking);
  }
  groups.upcoming.sort((a, b) => a.trip.departure.localeCompare(b.trip.departure));
  groups.past.sort((a, b) => b.trip.departure.localeCompare(a.trip.departure));
  return groups;
}

// ---- Passenger dashboard ----

/** Trips still ahead or under way, soonest first. Includes cancelled trips waiting for a choice. */
export const currentTrips = <T extends Booking>(bookings: T[], now: Now = new Date()) => bookings
  .filter((booking) => holdsSeats(booking.status)
    && new Date(booking.trip.arrival) > new Date(now))
  .sort((a, b) => a.trip.departure.localeCompare(b.trip.departure));

export type TripPhase = 'scheduled' | 'underway' | 'completed' | 'cancelled';

export function tripPhase({ trip, tripCancelled }: Booking, now: Now = new Date()): TripPhase {
  if (tripCancelled || trip.cancelled) return 'cancelled';
  if (new Date(trip.departure) > new Date(now)) return 'scheduled';
  return new Date(trip.arrival) > new Date(now) ? 'underway' : 'completed';
}

export type BookingState = 'reserved' | 'confirmed' | 'completed' | 'cancelled' | 'expired';

/** A booking's status without its payment, which `paymentState` gives. */
export function bookingState(booking: Booking, now: Now = new Date()): BookingState {
  if (booking.status === 'cancelled' || booking.status === 'expired') return booking.status;
  if (booking.tripCancelled) return 'cancelled';
  if (booking.status === 'reserved') return 'reserved';
  return tripPhase(booking, now) === 'completed' ? 'completed' : 'confirmed';
}

export type PaymentState = 'due' | 'paid' | 'refundDue' | 'refunded' | 'none';

export function paymentState(booking: Booking): PaymentState {
  if (booking.refund === 'due') return 'refundDue';
  if (booking.refund === 'refunded') return 'refunded';
  if (booking.paidAt) return 'paid';
  return booking.status === 'reserved' ? 'due' : 'none';
}

export function travelStats(bookings: Booking[], now: Now = new Date()) {
  const states = bookings.map((booking) => bookingState(booking, now));
  const count = (...wanted: BookingState[]) =>
    states.filter((state) => wanted.includes(state)).length;
  return {
    total: bookings.length,
    upcoming: count('reserved', 'confirmed'),
    completed: count('completed'),
    cancelled: count('cancelled'),
  };
}

export type BookingSort = 'travelLatest' | 'travelSoonest' | 'booked' | 'amountHigh' | 'amountLow';

export interface BookingFilters {
  query: string;
  state: string;
  payment: string;
  /** Travel dates in Cameroon, as YYYY-MM-DD. Both are included. */
  from: string;
  to: string;
  sort: string;
}

const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const orders: Record<BookingSort, (a: Booking, b: Booking) => number> = {
  travelLatest: (a, b) => b.trip.departure.localeCompare(a.trip.departure),
  travelSoonest: (a, b) => a.trip.departure.localeCompare(b.trip.departure),
  booked: (a, b) => b.createdAt.localeCompare(a.createdAt),
  amountHigh: (a, b) => b.total - a.total,
  amountLow: (a, b) => a.total - b.total,
};

/** Every word of the search must be in the reference, the cities or the operator's name. */
export function filterBookings(bookings: Booking[], filters: BookingFilters, now: Now = new Date()) {
  const words = plain(filters.query).split(/\s+/).filter(Boolean);
  const order = orders[filters.sort as BookingSort] ?? orders.travelLatest;
  return bookings
    .filter((booking) => {
      const { reference, trip } = booking;
      const text = plain([reference, trip.from.name, trip.to.name, trip.agency.name].join(' '));
      const date = localDate(trip.departure);
      return words.every((word) => text.includes(word))
        && (!filters.state || bookingState(booking, now) === filters.state)
        && (!filters.payment || paymentState(booking) === filters.payment)
        && (!filters.from || date >= filters.from)
        && (!filters.to || date <= filters.to);
    })
    .sort(order);
}

// ---- Operator staff ----

export const hasDeparted = (trip: Pick<Trip, 'departure'>, now: Now = new Date()) =>
  new Date(trip.departure) <= new Date(now);

export interface Override {
  called?: boolean;
  reason?: string;
}

/** A change outside the rules needs staff to have phoned the passenger, and to say why. */
export const isForced = (override?: Override | null) =>
  Boolean(override?.called && override.reason?.trim());

/** After departure, only a forced change can cancel or move a booking. */
export const needsOverride = (booking: Pick<Booking, 'trip'>, now: Now = new Date()) =>
  hasDeparted(booking.trip, now);

/** A forced move can change trips, but only to one that costs the passenger the same. */
export const isSimilarTrip = (from: Trip, to: Trip, now: Now = new Date()) =>
  from.agency.id === to.agency.id
  && from.from.id === to.from.id
  && from.to.id === to.to.id
  && from.seatPrice === to.seatPrice
  && !to.cancelled
  && !hasDeparted(to, now);

/** After the operator cancels a trip, any later trip on the route will do, at no extra cost. */
export const isReplacementTrip = (from: Trip, to: Trip, now: Now = new Date()) =>
  from.id !== to.id && isSimilarTrip({ ...from, seatPrice: to.seatPrice }, to, now);
