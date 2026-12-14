import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as http from '../src/api/http.js';
import { buildSeats } from '../src/domain/layouts.js';

const stored = new Map();
globalThis.localStorage = {
  getItem: (key) => stored.get(key) ?? null,
  setItem: (key, value) => stored.set(key, value),
  removeItem: (key) => stored.delete(key),
};

const id = 'a'.repeat(24);
const bus = {
  _id: id, agency: 'City', from: 'Douala', to: 'Kribi', date: '2030-01-01', departure: '22:00',
  arrival: '02:30', duration: '4h 30m', price: 3500, type: 'VIP', seats: 6,
};
const booking = {
  bookingId: 'BK-1', bus, seats: ['S2'], passenger: {}, total: 3500, status: 'Pending',
  paymentStatus: 'Unpaid', createdAt: '2029-12-01T00:00:00.000Z',
};

function serve(routes) {
  globalThis.fetch = async (url, { method }) => {
    const [status, body] = routes[`${method} ${url}`];
    return { ok: status < 400, status, json: async () => body };
  };
}

test('a bus becomes a trip with numbered seats', async () => {
  const seatMap = Array.from({ length: 6 }, (_, i) => ({ seatNumber: `S${i + 1}`, available: i !== 1 }));
  serve({ [`GET /buses/${id}`]: [200, bus], [`GET /buses/${id}/availability`]: [200, { seatMap }] });
  const trip = await http.getTrip(id);
  assert.equal(trip.departure, '2030-01-01T21:00:00.000Z');
  assert.equal(trip.durationMinutes, 270);
  assert.deepEqual(trip.seats.map((seat) => seat.status), ['free', 'taken', 'free', 'free', 'free', 'free']);
  // Pages rebuild the plan from the layout, so both must agree.
  const plan = buildSeats(trip.layout);
  assert.deepEqual(plan, trip.seats.map(({ status, ...seat }) => seat));
});

test('a retry after a lost answer returns the booking already made', async () => {
  serve({ 'POST /bookings': [409, { seats: ['S2'] }], 'GET /bookings/user': [200, [booking]] });
  const found = await http.createBooking({ tripId: id, seats: ['2'], contact: {}, expectedTotal: 3500 });
  assert.equal(found.reference, 'BK-1');
  assert.equal(found.status, 'reserved');
  serve({ 'POST /bookings': [409, { seats: ['S3'] }], 'GET /bookings/user': [200, []] });
  await assert.rejects(
    http.createBooking({ tripId: id, seats: ['3'], contact: {}, expectedTotal: 3500 }),
    (error) => error.code === 'SEATS_TAKEN' && error.details.seats[0] === '3',
  );
});

test('an ended session and bad IDs give the codes pages expect', async () => {
  stored.set('transpohub.token', 'old');
  serve({ 'GET /auth/profile': [401, {}] });
  assert.equal(await http.me(), null);
  assert.equal(stored.size, 0);
  await assert.rejects(http.getTrip('abc'), (error) => error.code === 'TRIP_NOT_FOUND');
});
