import { config } from '../config.ts';
import type {
  Booking, BookingStatus, IsoTime, Price, Trip,
} from '../types/domain.ts';
import { addHours } from './time.ts';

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
