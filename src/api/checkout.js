// INTEGRATION PLACEHOLDER: backend modules 7 (seat holds) and 9 (payments).
// A browser-only stand-in for holding seats during checkout and for paying online. When the backend
// has these modules, add the same functions to src/api/live.ts and delete this file.
import { config } from '../config.ts';
import { isOpenForBooking } from '../domain/booking.ts';
import { isPassengerCount } from '../domain/search.ts';
import { addHours } from '../domain/time.ts';
import { phoneError } from '../domain/validation.ts';
import { ApiError } from './error.ts';
import {
  activeHolds, failOnFields, load, ownBooking, publicBooking, randomId, requireTrip, requireUser,
  respond, save,
} from './store.js';

const publicHold = ({
  id, tripId, seats, expiresAt,
}) => ({
  holdId: id, tripId, seats, expiresAt,
});

/**
 * Hold seats while the passenger checks out. Anyone can hold seats, signed in or not, because
 * signing in happens during checkout. `replace` is an earlier hold of theirs to give up.
 */
export async function holdSeats({ tripId, seats, replace = null }) {
  const db = load();
  db.holds = activeHolds(db).filter((hold) => hold.id !== replace);
  const trip = requireTrip(db, tripId);
  if (trip.cancelled || trip.agency.suspended || !isOpenForBooking(trip.departure)) {
    throw new ApiError('BOOKING_CLOSED', 'Booking for this trip has closed. Choose a later trip.');
  }
  const known = new Set(trip.seats.map((seat) => seat.id));
  if (!isPassengerCount(seats.length) || new Set(seats).size !== seats.length
    || !seats.every((id) => known.has(id))) {
    throw new ApiError('INVALID_SEATS', 'This seat choice is not valid for this trip.');
  }
  const unavailable = trip.seats
    .filter((seat) => seats.includes(seat.id) && seat.status !== 'free')
    .map((seat) => seat.id);
  if (unavailable.length) {
    save(db);
    throw new ApiError('SEATS_TAKEN', 'Part of your seat choice is no longer available.', {
      seats: unavailable,
    });
  }
  const hold = {
    id: randomId(),
    tripId,
    seats,
    expiresAt: addHours(new Date(), config.seatHoldMinutes / 60),
  };
  db.holds.push(hold);
  save(db);
  return respond(publicHold(hold));
}

/** A hold that has run out or been used is gone. */
export async function getHold(holdId) {
  const hold = activeHolds(load()).find((item) => item.id === holdId);
  if (!hold) throw new ApiError('HOLD_EXPIRED', 'Your seats are no longer held.');
  return respond(publicHold(hold));
}

export async function releaseHold(holdId) {
  const db = load();
  db.holds = activeHolds(db).filter((hold) => hold.id !== holdId);
  save(db);
  return respond(null);
}

// ---- Payments ----

const methods = new Set(config.paymentMethods);
const mobileMoney = new Set(['mtn', 'orange']);

const publicPayment = ({
  id, reference, method, amount, status, createdAt, updatedAt,
}) => ({
  id, reference, method, amount, status, createdAt, updatedAt,
});

function ownPayment(db, id) {
  const user = requireUser(db);
  const payment = (db.payments ?? []).find((item) => item.id === id && item.userId === user.id);
  if (!payment) throw new ApiError('NOT_FOUND', 'There is no payment like this.');
  return payment;
}

/**
 * Ask the provider to collect the total. With mobile money the payer approves on their phone; with
 * a card they would go to the provider's page. Only the server marks a booking as paid.
 */
export async function startPayment(reference, { method, phone = '' }) {
  const db = load();
  const booking = ownBooking(db, reference);
  if (booking.status !== 'reserved' || booking.tripCancelled) {
    throw new ApiError('INVALID_STATUS', 'Only an unpaid reservation can be paid.');
  }
  failOnFields({
    method: methods.has(method) ? '' : 'paymentMethod',
    payPhone: mobileMoney.has(method) ? phoneError(phone) : '',
  });
  db.payments ??= [];
  const now = new Date().toISOString();
  // Only one payment can be waiting for each booking.
  for (const item of db.payments) {
    if (item.reference === reference && item.status === 'pending') {
      item.status = 'cancelled';
      item.updatedAt = now;
    }
  }
  const payment = {
    id: randomId(),
    userId: booking.userId,
    reference,
    method,
    phone: mobileMoney.has(method) ? phone.trim() : null,
    amount: booking.total,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
  };
  db.payments.push(payment);
  save(db);
  return respond(publicPayment(payment));
}

export async function getPayment(id) {
  return respond(publicPayment(ownPayment(load(), id)));
}

export async function cancelPayment(id) {
  const db = load();
  const payment = ownPayment(db, id);
  if (payment.status === 'pending') {
    payment.status = 'cancelled';
    payment.updatedAt = new Date().toISOString();
    save(db);
  }
  return respond(publicPayment(payment));
}

/**
 * Review tool only: act as the provider and approve or decline a waiting payment. The real
 * provider tells the backend, and the page learns of it by asking for the payment's status.
 */
export async function previewSettlePayment(id, outcome) {
  const db = load();
  const payment = ownPayment(db, id);
  if (payment.status !== 'pending') {
    throw new ApiError('INVALID_STATUS', 'This payment is no longer waiting.');
  }
  const now = new Date().toISOString();
  const booking = ownBooking(db, payment.reference);
  // A booking that expired or was cancelled meanwhile can't be paid; the provider refunds it.
  const canPay = booking.status === 'reserved' && !booking.tripCancelled;
  payment.status = outcome === 'successful' && canPay ? 'successful' : 'failed';
  payment.updatedAt = now;
  if (payment.status === 'successful') {
    booking.status = 'paid';
    booking.paidAt = now;
    booking.paymentMethod = payment.method;
    booking.payment = {
      amount: payment.amount,
      receipt: `ONLINE-${payment.id.slice(0, 8).toUpperCase()}`,
      receivedAt: now,
      by: 'Online payment',
    };
  }
  save(db);
  return respond({ payment: publicPayment(payment), booking: publicBooking(booking) });
}
