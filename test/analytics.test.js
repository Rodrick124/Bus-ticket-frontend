import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analyse, feeLedger, periodStart } from '../src/domain/analytics.js';

const booking = (departure, status, subtotal = 5000, extra = {}) => ({
  status,
  subtotal,
  seats: ['1', '2'],
  trip: { departure, agency: { name: 'Demo' }, from: { name: 'Douala' }, to: { name: 'Yaoundé' } },
  ...extra,
});

test('weeks start on Monday and months on the first', () => {
  assert.equal(periodStart('2026-12-06', 'week'), '2026-11-30');
  assert.equal(periodStart('2026-12-07', 'week'), '2026-12-07');
  assert.equal(periodStart('2027-01-31', 'month'), '2027-01-01');
});

test('money, losses and rankings cover only the shown periods', () => {
  const now = new Date('2027-01-15T10:00:00Z');
  const { rows, totals, routes, times } = analyse([
    booking('2027-01-10T05:00:00Z', 'paid'),
    booking('2027-01-10T05:00:00Z', 'reserved', 7000),
    booking('2027-01-11T05:00:00Z', 'reserved', 9000, { tripCancelled: true }),
    booking('2027-01-11T05:00:00Z', 'cancelled'),
    booking('2026-08-01T05:00:00Z', 'expired'),
    booking('2026-07-31T05:00:00Z', 'paid', 99000), // Seven months back, so left out.
  ], 'month', now);
  assert.deepEqual(rows.map((row) => row.start).slice(0, 2), ['2026-08-01', '2026-09-01']);
  assert.equal(rows.at(-1).start, '2027-01-01');
  assert.deepEqual(totals, {
    paid: 5000, due: 7000, cancelled: 1, expired: 1,
  });
  assert.deepEqual(routes, [['Douala|Yaoundé', 6]]);
  assert.deepEqual(times, [['06:00', 6]]);
});

test('future bookings move the last period forward', () => {
  const { rows } = analyse([booking('2027-01-20T05:00:00Z', 'paid')], 'day', new Date('2027-01-15T10:00:00Z'));
  assert.equal(rows.length, 14);
  assert.equal(rows.at(-1).start, '2027-01-20');
});

test('fees are owed by month of payment, and only while a booking stays paid', () => {
  const paid = (paidAt, status = 'paid') => ({
    status, paidAt, fee: 250, trip: { agency: { id: 'a' } },
  });
  const rows = feeLedger([
    paid('2026-12-31T23:30:00Z'), // Already January in Cameroon.
    paid('2027-01-05T10:00:00Z'),
    paid('2027-01-05T10:00:00Z', 'cancelled'),
  ], [{ agencyId: 'a', month: '2027-01', amount: 750 }]);
  assert.deepEqual(rows, [{
    agencyId: 'a', month: '2027-01', owed: 500, received: 750, outstanding: -250,
  }]);
});
