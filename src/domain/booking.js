import { config } from '../config.js';
import { addHours } from './time.js';

export function priceFor(seatPrice, seatCount, feeRate) {
  const subtotal = seatPrice * seatCount;
  const fee = Math.round(subtotal * feeRate);
  return { subtotal, fee, total: subtotal + fee };
}

export const isOpenForBooking = (departure, now = new Date()) =>
  new Date(now) < new Date(addHours(departure, -config.bookingCutoffHours));

/** The end of the payment window or the cut-off before departure, whichever is earlier. */
export function paymentDeadline(departure, now = new Date()) {
  const windowEnd = addHours(now, config.paymentWindowHours);
  const cutoff = addHours(departure, -config.paymentCutoffHours);
  return windowEnd < cutoff ? windowEnd : cutoff;
}

export const holdsSeats = (status) => status === 'reserved' || status === 'paid';

export const canTravelerCancel = (booking, now = new Date()) =>
  booking.status === 'reserved' && new Date(now) < new Date(booking.trip.departure);

export const isOverdue = (booking, now = new Date()) =>
  booking.status === 'reserved' && !booking.tripCancelled && Boolean(booking.paymentDeadline)
  && new Date(now) >= new Date(booking.paymentDeadline);

export function groupBookings(bookings, now = new Date()) {
  const groups = { upcoming: [], past: [], cancelled: [], expired: [] };
  for (const booking of bookings) {
    if (!holdsSeats(booking.status)) groups[booking.status].push(booking);
    else if (new Date(booking.trip.departure) <= new Date(now)) groups.past.push(booking);
    else groups.upcoming.push(booking);
  }
  groups.upcoming.sort((a, b) => a.trip.departure.localeCompare(b.trip.departure));
  groups.past.sort((a, b) => b.trip.departure.localeCompare(a.trip.departure));
  return groups;
}

// ---- Agency staff ----

export const hasDeparted = (trip, now = new Date()) => new Date(trip.departure) <= new Date(now);

/** A change outside the rules needs staff to have phoned the passenger, and to say why. */
export const isForced = (override) =>
  Boolean(override?.called && override.reason?.trim());

/** After departure, only a forced change can cancel or move a booking. */
export const needsOverride = (booking, now = new Date()) => hasDeparted(booking.trip, now);

/** A forced move can change trips, but only to one that costs the passenger the same. */
export const isSimilarTrip = (from, to, now = new Date()) =>
  from.agency.id === to.agency.id
  && from.from.id === to.from.id
  && from.to.id === to.to.id
  && from.seatPrice === to.seatPrice
  && !to.cancelled
  && !hasDeparted(to, now);

/** After the agency cancels a trip, any later trip on the route will do, at no extra cost. */
export const isReplacementTrip = (from, to, now = new Date()) =>
  from.id !== to.id && isSimilarTrip({ ...from, seatPrice: to.seatPrice }, to, now);
