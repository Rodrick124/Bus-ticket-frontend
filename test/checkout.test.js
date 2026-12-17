import assert from 'node:assert/strict';
import { beforeEach, test } from 'vitest';
import * as checkout from '../src/api/checkout.js';
import * as api from '../src/api/mock.js';
import { canPayOnline, isTicket, secondsLeft } from '../src/domain/booking.ts';
import { addDays, localDate } from '../src/domain/time.ts';

const KEY = 'transpohub.preview.v2';
const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  },
});
beforeEach(() => store.clear());

const password = 'a long test password 2026';
const contact = { name: 'Ada Traveler', phone: '677123456', email: 'a@example.com' };
const hasCode = (code) => (error) => error.code === code;

async function signUp(email = 'a@example.com') {
  const { previewToken } = await api.register({ email, password });
  return api.verifyEmail({ token: previewToken });
}

async function firstTrip() {
  const [trip] = await api.searchTrips({
    from: 'douala', to: 'yaounde', date: addDays(localDate(), 3), passengers: 2,
  });
  const free = trip.seats.filter((seat) => seat.status === 'free').map((seat) => seat.id);
  return { trip, free };
}

const totalFor = (trip, count) =>
  Math.round(trip.seatPrice * count) + Math.round(trip.seatPrice * count * trip.feeRate);

/** Change the saved demo data, as time passing would. */
function changeDb(change) {
  const db = JSON.parse(store.get(KEY));
  change(db);
  store.set(KEY, JSON.stringify(db));
}

test('held seats are unavailable to others, but free to the passenger holding them', async () => {
  const { trip, free } = await firstTrip();
  const seats = free.slice(0, 2);
  const hold = await checkout.holdSeats({ tripId: trip.id, seats });
  assert.deepEqual(hold.seats, seats);
  assert.ok(secondsLeft(hold.expiresAt) > 0);

  const forOthers = await api.getTrip(trip.id);
  assert.deepEqual(
    forOthers.seats.filter((seat) => seats.includes(seat.id)).map((seat) => seat.status),
    ['held', 'held'],
  );
  await assert.rejects(checkout.holdSeats({ tripId: trip.id, seats }), hasCode('SEATS_TAKEN'));

  const forHolder = await api.getTrip(trip.id, { holdId: hold.holdId });
  assert.ok(forHolder.seats.filter((seat) => seats.includes(seat.id))
    .every((seat) => seat.status === 'free'));

  // Choosing again replaces the passenger's own hold instead of blocking them.
  const again = await checkout.holdSeats({ tripId: trip.id, seats, replace: hold.holdId });
  await assert.rejects(checkout.getHold(hold.holdId), hasCode('HOLD_EXPIRED'));
  assert.equal((await checkout.getHold(again.holdId)).holdId, again.holdId);
});

test('a hold that runs out frees its seats', async () => {
  const { trip, free } = await firstTrip();
  const hold = await checkout.holdSeats({ tripId: trip.id, seats: [free[0]] });
  changeDb((db) => { db.holds[0].expiresAt = new Date(Date.now() - 1000).toISOString(); });
  await assert.rejects(checkout.getHold(hold.holdId), hasCode('HOLD_EXPIRED'));
  const seat = (await api.getTrip(trip.id)).seats.find((item) => item.id === free[0]);
  assert.equal(seat.status, 'free');
});

test('reserving uses the hold and names each passenger', async () => {
  await signUp();
  const { trip, free } = await firstTrip();
  const seats = free.slice(0, 2);
  const hold = await checkout.holdSeats({ tripId: trip.id, seats });
  const request = {
    tripId: trip.id,
    seats,
    contact,
    holdId: hold.holdId,
    paymentChoice: 'online',
    expectedTotal: totalFor(trip, 2),
  };
  await assert.rejects(
    api.createBooking({ ...request, passengers: [{ seat: seats[1], name: '' }] }, 'k1'),
    (error) => error.code === 'VALIDATION' && error.fields[`passenger-${seats[1]}`] === 'passengerName',
  );
  const booking = await api.createBooking({
    ...request, passengers: [{ seat: seats[1], name: 'Ben Traveler' }],
  }, 'k2');
  assert.deepEqual(booking.passengers, [
    { seat: seats[0], name: 'Ada Traveler' }, { seat: seats[1], name: 'Ben Traveler' },
  ]);
  assert.equal(booking.paymentChoice, 'online');
  assert.equal(booking.holdId, undefined);
  // The hold is used up, and the seats are now booked.
  await assert.rejects(checkout.getHold(hold.holdId), hasCode('HOLD_EXPIRED'));
  const after = await api.getTrip(trip.id);
  assert.ok(after.seats.filter((seat) => seats.includes(seat.id))
    .every((seat) => seat.status === 'taken'));
});

async function reservation() {
  await signUp();
  const { trip, free } = await firstTrip();
  return api.createBooking({
    tripId: trip.id, seats: [free[0]], contact, expectedTotal: totalFor(trip, 1),
  }, 'key');
}

test('an approved online payment makes the booking a ticket', async () => {
  const booking = await reservation();
  assert.ok(canPayOnline(booking) && !isTicket(booking));
  await assert.rejects(
    checkout.startPayment(booking.reference, { method: 'mtn', phone: '12' }),
    (error) => error.code === 'VALIDATION' && error.fields.payPhone === 'phone',
  );
  await assert.rejects(
    checkout.startPayment(booking.reference, { method: 'cash' }),
    (error) => error.code === 'VALIDATION' && error.fields.method === 'paymentMethod',
  );
  const first = await checkout.startPayment(booking.reference, { method: 'mtn', phone: '677123456' });
  assert.equal(first.status, 'pending');
  assert.equal(first.amount, booking.total);
  // Starting again replaces the waiting payment.
  const second = await checkout.startPayment(booking.reference, { method: 'card' });
  assert.equal((await checkout.getPayment(first.id)).status, 'cancelled');

  const result = await checkout.previewSettlePayment(second.id, 'successful');
  assert.equal(result.payment.status, 'successful');
  const paid = await api.getBooking(booking.reference);
  assert.equal(paid.status, 'paid');
  assert.equal(paid.paymentMethod, 'card');
  assert.ok(isTicket(paid) && !canPayOnline(paid));
  assert.equal(paid.payment, undefined, 'receipt details stay private');
  await assert.rejects(checkout.startPayment(booking.reference, { method: 'card' }), hasCode('INVALID_STATUS'));
});

test('a declined or cancelled payment leaves the reservation to pay later', async () => {
  const booking = await reservation();
  const declined = await checkout.startPayment(booking.reference, { method: 'orange', phone: '699000000' });
  await checkout.previewSettlePayment(declined.id, 'failed');
  assert.equal((await checkout.getPayment(declined.id)).status, 'failed');
  assert.equal((await api.getBooking(booking.reference)).status, 'reserved');

  const cancelled = await checkout.startPayment(booking.reference, { method: 'card' });
  assert.equal((await checkout.cancelPayment(cancelled.id)).status, 'cancelled');
  await assert.rejects(checkout.previewSettlePayment(cancelled.id, 'successful'), hasCode('INVALID_STATUS'));
  assert.equal((await api.getBooking(booking.reference)).status, 'reserved');
});

test('a payment that arrives after the booking was cancelled does not pay it', async () => {
  const booking = await reservation();
  const payment = await checkout.startPayment(booking.reference, { method: 'card' });
  await api.cancelBooking(booking.reference);
  const result = await checkout.previewSettlePayment(payment.id, 'successful');
  assert.equal(result.payment.status, 'failed');
  assert.equal((await api.getBooking(booking.reference)).status, 'cancelled');
});

test('nobody else can see or settle a payment', async () => {
  const booking = await reservation();
  const payment = await checkout.startPayment(booking.reference, { method: 'card' });
  await api.logout();
  await signUp('b@example.com');
  await assert.rejects(checkout.getPayment(payment.id), hasCode('NOT_FOUND'));
  await assert.rejects(checkout.previewSettlePayment(payment.id, 'successful'), hasCode('NOT_FOUND'));
});
