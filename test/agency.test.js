import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import * as agency from '../src/api/agency.js';
import { devPassword } from '../src/api/devAccounts.js';
import * as api from '../src/api/mock.js';
import { addDays, formatTime, localDate } from '../src/domain/time.js';

const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  },
});

const signIn = (email) => api.login({ email, password: devPassword });
const hasCode = (code) => (error) => error.code === code;
const contact = { name: 'Walk In', phone: '677123456', email: '' };
const now = () => `${localDate()}T${formatTime(new Date())}`;

beforeEach(async () => {
  store.clear();
  await signIn('agency@example.com');
});

async function freeSeats(days = 3) {
  const [trip] = await agency.listAgencyTrips(addDays(localDate(), days));
  const { trip: full } = await agency.getAgencyTrip(trip.id);
  return { trip: full, free: full.seats.filter((s) => s.status === 'free').map((s) => s.id) };
}

async function book(seatCount = 1) {
  const { trip, free } = await freeSeats();
  const booking = await agency.createCounterBooking({
    tripId: trip.id, seats: free.slice(0, seatCount), contact,
  });
  return { booking, trip, free: free.slice(seatCount) };
}

test('travelers cannot use agency functions', async () => {
  await signIn('traveler@example.com');
  await assert.rejects(agency.getAgencyOverview(), hasCode('FORBIDDEN'));
  await assert.rejects(agency.listAgencyBookings(), hasCode('FORBIDDEN'));
});

test('an agency only reaches its own trips', async () => {
  const all = await api.searchTrips({
    from: 'douala', to: 'yaounde', date: addDays(localDate(), 3), passengers: 1,
  });
  const other = all.find((trip) => trip.agency.id !== 'demo-1');
  await assert.rejects(agency.getAgencyTrip(other.id), hasCode('TRIP_NOT_FOUND'));
});

test('a counter booking takes the seat from travelers', async () => {
  const { booking, trip } = await book();
  const seen = await api.getTrip(trip.id);
  assert.equal(seen.seats.find((s) => s.id === booking.seats[0]).status, 'taken');
  await assert.rejects(
    agency.createCounterBooking({ tripId: trip.id, seats: booking.seats, contact }),
    hasCode('SEATS_TAKEN'),
  );
});

test('a payment needs the right amount and a new receipt, and only paid people board', async () => {
  const { booking } = await book();
  const { reference, total } = booking;
  const pay = (details) => agency.recordPayment(reference, {
    amount: total, receipt: 'R-1', receivedAt: now(), ...details,
  });
  await assert.rejects(agency.setBoarded(reference, true), hasCode('NOT_PAID'));
  await assert.rejects(pay({ amount: total - 1 }), hasCode('AMOUNT_MISMATCH'));
  await assert.rejects(pay({ receipt: 'demo-1' }), hasCode('DUPLICATE_RECEIPT'));
  await assert.rejects(pay({ receipt: ' ' }), hasCode('VALIDATION'));
  assert.equal((await pay()).status, 'paid');
  assert.equal((await agency.setBoarded(reference, true)).boarded, true);
  await assert.rejects(pay({ receipt: 'R-2' }), hasCode('INVALID_STATUS'));
});

test('cancelling a paid booking needs a reason and flags a refund', async () => {
  const { booking } = await book();
  await agency.recordPayment(booking.reference, {
    amount: booking.total, receipt: 'R-9', receivedAt: now(),
  });
  await assert.rejects(agency.cancelAgencyBooking(booking.reference), hasCode('VALIDATION'));
  const cancelled = await agency.cancelAgencyBooking(booking.reference, { reason: 'Asked' });
  assert.equal(cancelled.refundDue, true);
  assert.equal(cancelled.history.at(-1).reason, 'Asked');
  await assert.rejects(
    agency.cancelAgencyBooking(booking.reference, { reason: 'Again' }),
    hasCode('INVALID_STATUS'),
  );
});

test('seats can move on one trip; changing trips needs a phone call and a reason', async () => {
  const { booking, trip, free } = await book();
  const moved = await agency.moveBooking(booking.reference, { tripId: trip.id, seats: [free[0]] });
  assert.deepEqual(moved.seats, [free[0]]);

  const later = (await agency.listAgencyTrips(addDays(localDate(), 4)))
    .find((item) => item.id.startsWith(trip.id.split('-').slice(0, 2).join('-'))
      && item.seatPrice === trip.seatPrice);
  const { trip: target } = await agency.getAgencyTrip(later.id);
  const seats = [target.seats.find((s) => s.status === 'free').id];
  await assert.rejects(
    agency.moveBooking(booking.reference, { tripId: later.id, seats }),
    hasCode('NEEDS_OVERRIDE'),
  );
  const forced = await agency.moveBooking(booking.reference, {
    tripId: later.id, seats, override: { called: true, reason: 'Missed the bus' },
  });
  assert.equal(forced.trip.id, later.id);
  assert.equal(forced.history.at(-1).called, true);
});

test('travelers do not see staff details', async () => {
  await signIn('traveler@example.com');
  const { searchTrips, createBooking, listBookings } = api;
  const [trip] = await searchTrips({
    from: 'douala', to: 'yaounde', date: addDays(localDate(), 3), passengers: 1,
  });
  await createBooking({
    tripId: trip.id,
    seats: [trip.seats.find((s) => s.status === 'free').id],
    contact: { ...contact, email: 'a@example.com' },
    expectedTotal: Math.round(trip.seatPrice * (1 + trip.feeRate)),
  }, 'key');
  const [mine] = await listBookings();
  for (const name of ['history', 'payment', 'boarded', 'refundDue']) assert.ok(!(name in mine));
});
