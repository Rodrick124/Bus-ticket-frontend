import assert from 'node:assert/strict';
import { beforeEach, test } from 'vitest';
import {
  bookingState, currentTrips, filterBookings, paymentState, travelStats, tripPhase,
} from '../src/domain/booking.ts';
import {
  needsPassword, passwordSchema, profileSchema,
} from '../src/validators/profile.ts';

// ---- Rules ----

const NOW = '2026-12-21T12:00:00.000Z';
const place = (name) => ({ id: name.toLowerCase(), name });
function booking(reference, changes = {}, trip = {}) {
  return {
    reference,
    status: 'paid',
    total: 5000,
    createdAt: '2026-12-01T10:00:00.000Z',
    paidAt: '2026-12-01T11:00:00.000Z',
    seats: ['3'],
    ...changes,
    trip: {
      from: place('Douala'),
      to: place('Yaoundé'),
      agency: { id: 'demo-1', name: 'Demo Express' },
      departure: '2026-12-22T08:00:00.000Z',
      arrival: '2026-12-22T12:00:00.000Z',
      ...trip,
    },
  };
}
const past = { departure: '2026-12-10T08:00:00.000Z', arrival: '2026-12-10T12:00:00.000Z' };
const underway = { departure: '2026-12-21T10:00:00.000Z', arrival: '2026-12-21T14:00:00.000Z' };

const samples = [
  booking('TH-NEXT', { total: 7000 }),
  booking('TH-DUE', { status: 'reserved', paidAt: null, createdAt: '2026-12-20T10:00:00.000Z' }),
  booking('TH-NOW', {}, underway),
  booking('TH-PAST', { total: 3000 }, { ...past, to: place('Bafoussam') }),
  booking('TH-GONE', { status: 'cancelled', refund: 'due' }),
  booking('TH-LATE', { status: 'expired', paidAt: null }, past),
  booking('TH-STOP', { tripCancelled: true }),
];
const references = (list) => list.map((item) => item.reference);

test('a trip stays on My trips until it arrives, and a cancelled one until the choice is made', () => {
  assert.deepEqual(
    references(currentTrips(samples, NOW)),
    ['TH-NOW', 'TH-NEXT', 'TH-DUE', 'TH-STOP'],
  );
  assert.deepEqual(samples.map((item) => tripPhase(item, NOW)), [
    'scheduled', 'scheduled', 'underway', 'completed', 'scheduled', 'completed', 'cancelled',
  ]);
});

test('the overview counts every booking once', () => {
  assert.deepEqual(travelStats(samples, NOW), {
    total: 7, upcoming: 3, completed: 1, cancelled: 2,
  });
});

test('booking and payment status are separate', () => {
  const state = (index) => [bookingState(samples[index], NOW), paymentState(samples[index])];
  assert.deepEqual(state(0), ['confirmed', 'paid']);
  assert.deepEqual(state(1), ['reserved', 'due']);
  assert.deepEqual(state(3), ['completed', 'paid']);
  assert.deepEqual(state(4), ['cancelled', 'refundDue']);
  assert.deepEqual(state(5), ['expired', 'none']);
});

test('bookings can be searched, filtered by status and travel date, and sorted', () => {
  const find = (filters) => references(filterBookings(samples, {
    query: '', state: '', payment: '', from: '', to: '', sort: '', ...filters,
  }, NOW));
  assert.equal(find({}).length, 7);
  // Accents and capitals do not matter, and every word must match.
  assert.equal(find({ query: 'yaounde DEMO' }).length, 6);
  assert.deepEqual(find({ query: 'th-past' }), ['TH-PAST']);
  assert.deepEqual(find({ query: 'bafoussam nowhere' }), []);
  assert.deepEqual(find({ state: 'expired' }), ['TH-LATE']);
  assert.deepEqual(find({ payment: 'refundDue' }), ['TH-GONE']);
  assert.deepEqual(find({ from: '2026-12-21', to: '2026-12-21' }), ['TH-NOW']);
  assert.deepEqual(find({ sort: 'amountHigh' })[0], 'TH-NEXT');
  assert.deepEqual(find({ sort: 'amountLow' })[0], 'TH-PAST');
  assert.deepEqual(find({ sort: 'booked' })[0], 'TH-DUE');
  // An address edited by hand falls back to the default order.
  assert.deepEqual(find({ sort: 'nonsense' }), find({ sort: 'travelLatest' }));
});

test('only a new email or phone needs the password', () => {
  const user = { email: 'ada@example.com', phone: '+237677123456' };
  const form = {
    name: 'Ada', email: 'ADA@example.com ', phone: '+237 677 123 456', currentPassword: '',
  };
  assert.equal(needsPassword(form, user), false);
  assert.ok(profileSchema(user).safeParse(form).success);
  const changed = profileSchema(user).safeParse({ ...form, email: 'new@example.com' });
  assert.deepEqual(changed.error.issues.map(({ path, message }) => [path[0], message]), [
    ['currentPassword', 'password'],
  ]);
  const passwords = (currentPassword, newPassword, repeatPassword) =>
    passwordSchema.safeParse({ currentPassword, newPassword, repeatPassword })
      .error?.issues.map(({ message }) => message);
  assert.equal(passwords('old secret 1', 'new secret 2', 'new secret 2'), undefined);
  assert.deepEqual(passwords('old secret 1', 'old secret 1', 'old secret 1'), ['samePassword']);
  assert.deepEqual(passwords('old secret 1', 'new secret 2', 'new secret 3'), ['repeatPassword']);
});

// ---- The demo API ----

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { api } = await import('../src/api/index.js');
const { addDays, localDate } = await import('../src/domain/time.ts');
const password = 'a long test password 2026';
const contact = { name: 'Test Traveler', phone: '677123456', email: 'traveler@example.com' };

beforeEach(async () => {
  store.clear();
  await api.login({ email: 'traveler@example.com', password });
});

async function book() {
  const [trip] = await api.searchTrips({
    from: 'douala', to: 'yaounde', date: addDays(localDate(), 2), passengers: 1,
  });
  const seat = trip.seats.find((item) => item.status === 'free').id;
  const total = trip.seatPrice + Math.round(trip.seatPrice * trip.feeRate);
  return api.createBooking(
    { tripId: trip.id, seats: [seat], contact, expectedTotal: total },
    crypto.randomUUID(),
  );
}

const types = (list) => list.map((item) => item.type);

test('payments list online and agency payments, and only the owner sees them', async () => {
  const { reference } = await book();
  const failed = await api.startPayment(reference, { method: 'card' });
  await api.previewSettlePayment(failed.id, 'failed');
  const paid = await api.startPayment(reference, { method: 'mtn', phone: '677123456' });
  await api.previewSettlePayment(paid.id, 'successful');

  const payments = await api.listPayments();
  assert.deepEqual(payments.map((item) => item.status).sort(), ['failed', 'successful']);
  const record = await api.getPaymentRecord(paid.id);
  assert.equal(record.reference, reference);
  assert.match(record.transaction, /^ONLINE-/);
  assert.equal(record.refund, null);
  assert.ok(record.paidAt);
  // Staff details stay private.
  assert.equal(record.booking.payment, undefined);
  assert.equal(record.booking.userId, undefined);

  await api.login({ email: 'admin@example.com', password });
  assert.deepEqual(await api.listPayments(), []);
  await assert.rejects(api.getPaymentRecord(paid.id), (error) => error.code === 'NOT_FOUND');
});

test('a payment recorded at the counter appears once, with the receipt number', async () => {
  const { reference, total } = await book();
  const db = JSON.parse(store.get('transpohub.preview.v2'));
  const now = new Date().toISOString();
  Object.assign(db.bookings.find((item) => item.reference === reference), {
    status: 'cancelled',
    paidAt: now,
    refundDue: true,
    cancelledAt: now,
    payment: {
      amount: total, receipt: 'COUNTER-7', receivedAt: now, by: 'Private Staff Name',
    },
  });
  store.set('transpohub.preview.v2', JSON.stringify(db));
  const payments = await api.listPayments();
  assert.equal(payments.length, 1);
  assert.equal(payments[0].method, 'agency');
  assert.equal(payments[0].transaction, 'COUNTER-7');
  assert.equal(payments[0].refund, 'due');
  assert.ok(!JSON.stringify(payments).includes('Private Staff Name'));
  assert.ok(types((await api.listNotifications()).items).includes('refundDue'));
});

test('bookings, payments and cancellations make notifications that can be read', async () => {
  const first = await book();
  const second = await book();
  await api.cancelBooking(second.reference);
  const payment = await api.startPayment(first.reference, { method: 'card' });
  await api.previewSettlePayment(payment.id, 'failed');

  const { items: all } = await api.listNotifications();
  assert.deepEqual(types(all).sort(), ['booked', 'booked', 'cancelled', 'paymentFailed']);
  assert.ok(all.every((item) => !item.read));
  // Newest first.
  assert.deepEqual(all.map((item) => item.at), all.map((item) => item.at).sort().reverse());

  const { items: next } = await api.markNotificationsRead([all[0].id]);
  assert.deepEqual(next.filter((item) => item.read).map((item) => item.id), [all[0].id]);
  await api.markNotificationsRead();
  assert.ok((await api.listNotifications()).items.every((item) => item.read));
});

test('a trip in the next day brings a reminder, but only with a ticket', async () => {
  const { reference } = await book();
  const change = (values) => {
    const db = JSON.parse(store.get('transpohub.preview.v2'));
    const saved = db.bookings.find((item) => item.reference === reference);
    Object.assign(saved, values);
    saved.trip.departure = new Date(Date.now() + 5 * 3_600_000).toISOString();
    store.set('transpohub.preview.v2', JSON.stringify(db));
  };
  change({});
  assert.ok(!types((await api.listNotifications()).items).includes('reminder'));
  change({ status: 'paid', paidAt: new Date(Date.now() - 1000).toISOString() });
  assert.ok(types((await api.listNotifications()).items).includes('reminder'));
});

test('a new email needs the password, must be free, and keeps the bookings', async () => {
  const { reference } = await book();
  const user = await api.me();
  const form = { name: user.name, phone: user.phone, email: 'moved@example.com' };
  const codes = (error) => error.fields;
  assert.deepEqual(await api.updateMe(form).catch(codes), { currentPassword: 'currentPassword' });
  assert.deepEqual(
    await api.updateMe({ ...form, email: 'admin@example.com', currentPassword: password }).catch(codes),
    { email: 'emailUsed' },
  );
  const saved = await api.updateMe({ ...form, currentPassword: password });
  assert.equal(saved.email, 'moved@example.com');
  assert.equal(saved.verified, false);
  assert.deepEqual(references(await api.listBookings()), [reference]);
  // A name alone needs no password.
  assert.equal((await api.updateMe({ ...form, name: 'New Name' })).name, 'New Name');
});

test('the phone check, password and preferences follow the rules', async () => {
  const { previewCode } = await api.sendPhoneCode();
  assert.match(previewCode, /^\d{6}$/);
  const wrong = previewCode === '000000' ? '000001' : '000000';
  assert.deepEqual(await api.verifyPhone(wrong).catch((error) => error.fields), { code: 'code' });
  assert.equal((await api.verifyPhone(previewCode)).phoneVerified, true);
  const { name, email } = await api.me();
  const moved = await api.updateMe({
    name, email, phone: '699 000 111', currentPassword: password,
  });
  assert.equal(moved.phoneVerified, false, 'a new number must be checked again');

  await assert.rejects(
    api.changePassword({ currentPassword: password, newPassword: 'short' }),
    (error) => error.fields.newPassword === 'passwordRules',
  );
  const preferences = await api.getNotificationPreferences();
  preferences.reminders.sms = true;
  await api.saveNotificationPreferences(preferences);
  assert.equal((await api.getNotificationPreferences()).reminders.sms, true);
  await api.logoutAll();
  assert.equal(await api.me(), null);
});
