import assert from 'node:assert/strict';
import { beforeEach, test } from 'vitest';
import { devAccounts, devPassword } from '../src/api/devAccounts.js';
import * as api from '../src/api/mock.js';
import { priceFor } from '../src/domain/booking.ts';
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

const password = 'a long test password 2026';
const contact = { name: 'Test Traveler', phone: '677123456', email: 'a@example.com' };

async function signUp(email) {
  const { previewToken } = await api.register({ email, password });
  return api.verifyEmail({ token: previewToken });
}

async function makeRequest(count = 1) {
  const date = addDays(localDate(), 3);
  const [trip] = await api.searchTrips({
    from: 'douala', to: 'yaounde', date, passengers: count,
  });
  const seats = trip.seats
    .filter((seat) => seat.status === 'free')
    .slice(0, count)
    .map((seat) => seat.id);
  const expectedTotal = priceFor(trip.seatPrice, count, trip.feeRate).total;
  return { tripId: trip.id, seats, contact, expectedTotal };
}

const hasCode = (code) => (error) => error.code === code;

beforeEach(() => store.clear());

test('retrying a request creates one booking', async () => {
  await signUp('a@example.com');
  const request = await makeRequest();
  const first = await api.createBooking(request, 'key');
  const second = await api.createBooking(request, 'key');
  assert.equal(first.reference, second.reference);
  assert.equal((await api.listBookings()).length, 1);
  await assert.rejects(
    api.createBooking({ ...request, seats: [] }, 'key'),
    hasCode('KEY_REUSED'),
  );
});

test('a booking needs from 1 to 9 seats', async () => {
  await signUp('a@example.com');
  const one = await makeRequest(1);
  await assert.rejects(
    api.createBooking({ ...one, seats: [], expectedTotal: 0 }, 'none'),
    hasCode('INVALID_SEATS'),
  );
  const ten = Array.from({ length: 10 }, (_, index) => String(index + 1));
  await assert.rejects(api.createBooking({ ...one, seats: ten }, 'ten'), hasCode('INVALID_SEATS'));
  assert.equal((await api.createBooking(one, 'one')).seats.length, 1);
});

test('overlapping groups never get a partial booking', async () => {
  await signUp('a@example.com');
  const request = await makeRequest(3);
  const expectedTotal = (request.expectedTotal / 3) * 2;
  const [first, shared, last] = request.seats;
  await api.createBooking({ ...request, seats: [first, shared], expectedTotal }, 'one');
  await assert.rejects(
    api.createBooking({ ...request, seats: [shared, last], expectedTotal }, 'two'),
    (error) => error.code === 'SEATS_TAKEN' && error.details.seats.join() === shared,
  );
  assert.equal((await api.listBookings()).length, 1);
});

test('a changed price must be accepted first', async () => {
  await signUp('a@example.com');
  const request = await makeRequest();
  await assert.rejects(
    api.createBooking({ ...request, expectedTotal: 1 }, 'key'),
    hasCode('PRICE_CHANGED'),
  );
});

test('cancelling or expiring a booking releases its seats', async () => {
  await signUp('a@example.com');
  const request = await makeRequest();
  const first = await api.createBooking(request, 'one');
  await api.cancelBooking(first.reference);
  await assert.rejects(api.cancelBooking(first.reference), hasCode('INVALID_STATUS'));

  const second = await api.createBooking(request, 'two');
  const db = JSON.parse(store.get(KEY));
  const saved = db.bookings.find((item) => item.reference === second.reference);
  saved.paymentDeadline = '2020-01-01T00:00:00.000Z';
  store.set(KEY, JSON.stringify(db));

  assert.equal((await api.getBooking(second.reference)).status, 'expired');
  const trip = await api.getTrip(request.tripId);
  const statuses = request.seats.map((id) => trip.seats.find((seat) => seat.id === id).status);
  assert.ok(statuses.every((status) => status === 'free'));
});

test('travelers cannot open or cancel each other’s bookings', async () => {
  await signUp('a@example.com');
  const { reference } = await api.createBooking(await makeRequest(), 'key');
  await signUp('b@example.com');
  assert.deepEqual(await api.listBookings(), []);
  await assert.rejects(api.getBooking(reference), hasCode('BOOKING_NOT_FOUND'));
  await assert.rejects(api.cancelBooking(reference), hasCode('BOOKING_NOT_FOUND'));
});

test('travelers must verify their email, and each link works once', async () => {
  const { previewToken } = await api.register({ email: 'c@example.com', password });
  await api.login({ email: 'C@example.com', password });
  await assert.rejects(api.createBooking(await makeRequest(), 'key'), hasCode('UNVERIFIED'));
  await api.verifyEmail({ token: previewToken });
  await assert.rejects(api.verifyEmail({ token: previewToken }), hasCode('INVALID_LINK'));
});

test('each development account can sign in with its role', async () => {
  for (const { email, role } of devAccounts) {
    const user = await api.login({ email, password: devPassword });
    assert.equal(user.role, role);
    assert.equal(user.verified, true);
  }
  assert.equal((await signUp('new@example.com')).role, 'passenger');
});

test('passwords are never stored', async () => {
  await signUp('a@example.com');
  await api.login({ email: 'a@example.com', password });
  assert.equal(store.get(KEY).includes(password), false);
});

test('preview data from the older version is removed', async () => {
  store.set('transpohub.preview.v1', '{"bookings":[]}');
  assert.equal(await api.me(), null);
  assert.equal(store.has('transpohub.preview.v1'), false);
});
