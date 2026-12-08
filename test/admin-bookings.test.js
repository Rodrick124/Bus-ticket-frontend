import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import * as admin from '../src/api/admin.js';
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
const now = () => `${localDate()}T${formatTime(new Date())}`;

beforeEach(async () => {
  store.clear();
  await signIn('admin@example.com');
  await admin.listAllBookings();
});

const find = async (match) => (await admin.listAllBookings()).bookings.find(match);
const upcoming = (status) => find((item) =>
  item.status === status && item.trip.departure > addDays(localDate(), 1));

/** Make an unpaid booking expire, as the passing of its deadline would. */
function expire(reference) {
  const db = JSON.parse(store.get('transpohub.preview.v2'));
  db.bookings.find((item) => item.reference === reference).paymentDeadline = '2026-01-01T00:00:00.000Z';
  store.set('transpohub.preview.v2', JSON.stringify(db));
}

const late = (booking, receipt) => admin.handleLatePayment(booking.reference, {
  amount: booking.total, receipt, receivedAt: now(), reason: 'Paid after hours',
});

test('staff cannot use admin corrections', async () => {
  const paid = await upcoming('paid');
  await signIn('agency@example.com');
  await assert.rejects(admin.reversePayment(paid.reference, { reason: 'x' }), hasCode('FORBIDDEN'));
  await assert.rejects(admin.markRefunded(paid.reference, { receipt: 'x' }), hasCode('FORBIDDEN'));
});

test('admin changes always need a reason and are logged', async () => {
  const booking = await upcoming('reserved');
  const pay = {
    amount: booking.total, receipt: 'ADM-1', receivedAt: now(),
  };
  await assert.rejects(agency.recordPayment(booking.reference, pay), hasCode('VALIDATION'));
  await agency.recordPayment(booking.reference, { ...pay, reason: 'Agency asked' });
  await assert.rejects(agency.cancelAgencyBooking(booking.reference), hasCode('VALIDATION'));

  const { trip } = await agency.getAgencyTrip(booking.trip.id, booking.reference);
  const seats = trip.seats.filter((seat) => seat.status === 'free').map((seat) => seat.id)
    .slice(-booking.seats.length);
  const move = { tripId: trip.id, seats };
  await assert.rejects(agency.moveBooking(booking.reference, move), hasCode('VALIDATION'));
  await agency.moveBooking(booking.reference, { ...move, reason: 'Wrong seat' });
  const { log } = await admin.getAdminOverview();
  assert.deepEqual(log.map((entry) => entry.action), ['moved', 'paid']);
});

test('reversing a payment cancels the booking, and keeps the record', async () => {
  const booking = await upcoming('paid');
  await assert.rejects(admin.reversePayment(booking.reference, {}), hasCode('VALIDATION'));
  const reversed = await admin.reversePayment(booking.reference, { reason: 'Typed twice' });
  assert.equal(reversed.status, 'cancelled');
  assert.equal(reversed.refundDue, false);
  assert.equal(reversed.payment.reversed, true);
  await assert.rejects(admin.markRefunded(booking.reference, { receipt: 'R' }), hasCode('INVALID_STATUS'));
});

test('a reversed payment with money received is refunded once', async () => {
  const booking = await upcoming('paid');
  await admin.reversePayment(booking.reference, { reason: 'Wrong booking', received: true });
  await assert.rejects(admin.markRefunded(booking.reference, {}), hasCode('VALIDATION'));
  assert.equal((await admin.markRefunded(booking.reference, { receipt: 'ref-1' })).refundDue, false);
  await assert.rejects(admin.markRefunded(booking.reference, { receipt: 'ref-2' }), hasCode('INVALID_STATUS'));
});

test('a late payment makes a new booking if there is room, and never reopens the old one', async () => {
  const booking = await upcoming('reserved');
  expire(booking.reference);
  const old = await late(booking, 'LATE-1');
  assert.equal(old.status, 'expired');
  assert.equal(old.refundDue, undefined);
  const made = await find((item) => item.payment?.receipt === 'LATE-1');
  assert.equal(made.status, 'paid');
  assert.deepEqual(made.seats, booking.seats);
  assert.equal(made.total, booking.total);
  await assert.rejects(late(booking, 'LATE-2'), hasCode('INVALID_STATUS'));
});

test('a late payment for a trip that has left is flagged for a refund', async () => {
  const booking = await find((item) => item.status === 'expired');
  const old = await late(booking, 'LATE-3');
  assert.equal(old.status, 'expired');
  assert.equal(old.refundDue, true);
});

test('service fees count paid bookings, and are received once', async () => {
  const { rows } = await admin.getFees();
  const row = rows.find((item) => item.outstanding > 0);
  const mark = (receipt, amount = row.outstanding) => admin.markFeeReceived({
    agencyId: row.agencyId, month: row.month, amount, receipt,
  });
  await assert.rejects(mark(''), hasCode('VALIDATION'));
  await assert.rejects(mark('FEE-1', row.outstanding + 1), hasCode('FEE_CHANGED'));
  await mark('fee-1');
  await assert.rejects(mark('FEE-2'), hasCode('FEE_CHANGED'));
  const after = (await admin.getFees()).rows
    .find((item) => item.month === row.month && item.agencyId === row.agencyId);
  assert.equal(after.outstanding, 0);
  await signIn('agency@example.com');
  await assert.rejects(admin.getFees(), hasCode('FORBIDDEN'));
});
