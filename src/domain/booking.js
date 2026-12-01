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
  booking.status === 'reserved' && new Date(now) >= new Date(booking.paymentDeadline);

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
