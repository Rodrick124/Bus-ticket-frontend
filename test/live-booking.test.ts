// @vitest-environment jsdom
// Trips, seats, bookings, payments and tickets from the backend, against a stand-in for its answers.
import { beforeEach, expect, test } from 'vitest';
import * as live from '../src/api/live.ts';
import { setAccessToken } from '../src/services/api.ts';
import {
  BOOKING, LOCK, startBackend, TRIP,
} from './helpers/backend.ts';

beforeEach(() => {
  sessionStorage.clear();
  setAccessToken('token');
});

const hold = (seats = ['1A']) =>
  live.holdSeats({ tripId: TRIP, seats, from: 'douala', to: 'yaounde' });
const create = (key = 'key-1') => live.createBooking({
  contact: { name: ' Ama Test ', phone: '677123456', email: 'ama@example.com' },
  passengers: [{ seat: '1A', name: 'Ama Test' }],
  holdId: LOCK,
}, key);

test('a search result has the cities, stations, lowest price and seats left', async () => {
  const { calls } = startBackend();
  const [trip] = await live.searchTrips({
    from: 'douala', to: 'yaounde', date: '2026-12-25', passengers: 2,
  });
  expect(calls[0]!.params).toMatchObject({ from: 'douala', to: 'yaounde', passengers: 2 });
  expect(trip).toMatchObject({
    id: TRIP, agency: { name: 'Fresh Lines' }, from: { id: 'douala' }, to: { id: 'yaounde', name: 'Yaoundé' },
    boarding: { name: 'Douala Central' }, travelClass: 'executive', amenities: ['wifi', 'charging'],
    seatPrice: 5000, pricesVary: true, freeSeats: 3, onSale: true, delayMinutes: 30,
  });
});

test('a trip has its seat plan, with a price and status for each seat', async () => {
  startBackend();
  const trip = await live.getTrip(TRIP, { from: 'douala', to: 'yaounde' });
  expect(trip.holdMinutes).toBe(5);
  expect(trip.seats!.map(({ id, status, price }) => [id, status, price])).toEqual([
    ['1A', 'free', 8000], ['1B', 'free', 5000], ['1C', 'free', 5000], ['1D', 'taken', 5000],
  ]);
  await expect(live.getTrip('demo-trip')).rejects.toMatchObject({ code: 'TRIP_NOT_FOUND' });
});

test('seats in the user’s own hold can still be chosen', async () => {
  startBackend();
  await hold(['1A']);
  const trip = await live.getTrip(TRIP);
  expect(trip.seats![0]!.status).toBe('free');
});

test('a seat taken first is named', async () => {
  startBackend({
    override: ({ url }) => (url.endsWith('/seat-locks') ? {
      status: 409,
      message: 'Some seats are no longer available',
      errors: [{ field: 'seats', message: 'Seat 1A is taken', code: 'SEAT_UNAVAILABLE' }],
    } : undefined),
  });
  await expect(hold()).rejects.toMatchObject({ code: 'SEATS_TAKEN', details: { seats: ['1A'] } });
});

test('booking sends the lock, its token and the key, and gives up the token after', async () => {
  const { find } = startBackend();
  expect(await hold()).toMatchObject({ holdId: LOCK, total: 8000, extensionsLeft: 2 });
  const booking = await create();
  const [call] = find('post', '/bookings');
  expect(call!.body).toMatchObject({
    lockId: LOCK, passengers: [{ seat: '1A', fullName: 'Ama Test' }],
    contact: { fullName: 'Ama Test', phone: '677123456' },
  });
  expect(call!.headers['Idempotency-Key']).toBe('key-1');
  expect(call!.headers['X-Seat-Lock-Token']).toBe('secret-token');
  expect(booking).toMatchObject({ reference: 'BK-TEST1', status: 'reserved', total: 8000, seats: ['1A'] });
  await expect(create()).rejects.toMatchObject({ code: 'HOLD_EXPIRED' });
});

test('after a lost connection the same booking can be sent again', async () => {
  let fails = true;
  const { find } = startBackend({
    override: ({ method, url }) => {
      if (method !== 'post' || url !== '/bookings' || !fails) return undefined;
      fails = false;
      throw new TypeError('Network Error');
    },
  });
  await hold();
  await expect(create()).rejects.not.toHaveProperty('code', 'HOLD_EXPIRED');
  await create();
  expect(find('post', '/bookings').map(({ headers }) => headers['Idempotency-Key']))
    .toEqual(['key-1', 'key-1']);
});

test('problems with a name or phone are shown on the form’s own fields', async () => {
  startBackend({
    override: ({ method, url }) => (method === 'post' && url === '/bookings' ? {
      status: 422,
      errors: [
        { field: 'passengers.0.fullName', message: 'Too short' },
        { field: 'contact.phone', message: 'Invalid phone' },
      ],
    } : undefined),
  });
  await hold();
  await expect(create()).rejects.toMatchObject({
    code: 'VALIDATION', fields: { 'passenger-1A': 'passengerName', phone: 'phone' },
  });
});

test('a paid booking has its ticket, and what cancelling returns', async () => {
  const backend = startBackend();
  backend.setStatus('confirmed');
  const booking = await live.getBooking('BK-TEST1');
  expect(booking).toMatchObject({
    status: 'paid', paymentMethod: 'mtn', refundIfCancelled: 4000,
    ticket: { number: 'TK-0001', code: 'signed.code' }, trip: { delayMinutes: 30 },
  });
  // Notifications open a booking by its ID.
  expect((await live.getBooking(BOOKING)).reference).toBe('BK-TEST1');
  const cancelled = await live.cancelBooking('BK-TEST1');
  expect(cancelled).toMatchObject({ status: 'cancelled', refund: 'due', refundAmount: 4000 });
});

test('a payment that is already waiting is opened instead of a second one', async () => {
  let started = false;
  startBackend({
    override: ({ method, url }) => {
      if (method !== 'post' || !url.endsWith('/payments')) return undefined;
      if (!started) { started = true; return undefined; }
      return {
        status: 409, message: 'Wait', errors: [{ code: 'PAYMENT_IN_PROGRESS', message: 'Waiting' }],
      };
    },
  });
  const first = await live.startPayment('BK-TEST1', { method: 'mtn', phone: '677123456' });
  expect(first).toMatchObject({ status: 'pending', canSimulate: true, url: null });
  const second = await live.startPayment('BK-TEST1', { method: 'orange', phone: '677123456' });
  expect(second).toMatchObject({ id: first.id, method: 'mtn', alreadyStarted: true });
});

test('a code that cannot be a ticket is refused without asking', async () => {
  const { calls } = startBackend();
  expect(await live.verifyTicket('x')).toMatchObject({ valid: false, result: 'invalid_code' });
  expect(calls).toHaveLength(0);
});
