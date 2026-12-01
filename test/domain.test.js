import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tripsFor } from '../src/api/catalog.js';
import {
  groupBookings, isOpenForBooking, paymentDeadline, priceFor, seatList, seatWord,
  shareText,
} from '../src/domain/booking.js';
import { buildSeats, describeSeats, layouts, neighbour } from '../src/domain/layouts.js';
import {
  dayPartOf, filterTrips, readPassengers, safeNext, searchErrors,
} from '../src/domain/search.js';
import {
  addDays, formatDuration, formatTime, isValidDate, localDate, toUtc,
} from '../src/domain/time.js';
import { phoneError } from '../src/domain/validation.js';

test('prices round the fee to a whole XAF', () => {
  assert.deepEqual(priceFor(5000, 3, 0.05), { subtotal: 15000, fee: 750, total: 15750 });
  assert.equal(priceFor(2510, 1, 0.05).fee, 126);
  assert.equal(priceFor(5000, 1, 0).total, 5000);
});

test('the payment deadline is the earlier of the window and the cut-off', () => {
  const departure = '2026-12-10T12:00:00.000Z';
  assert.equal(paymentDeadline(departure, '2026-12-01T00:00:00.000Z'), '2026-12-01T12:00:00.000Z');
  assert.equal(paymentDeadline(departure, '2026-12-10T08:00:00.000Z'), '2026-12-10T10:00:00.000Z');
});

test('booking closes exactly at the cut-off', () => {
  const departure = '2026-12-10T12:00:00.000Z';
  assert.equal(isOpenForBooking(departure, '2026-12-10T08:59:59.000Z'), true);
  assert.equal(isOpenForBooking(departure, '2026-12-10T09:00:00.000Z'), false);
});

test('dates use Cameroon time', () => {
  assert.equal(localDate('2026-12-01T23:30:00.000Z'), '2026-12-02');
  assert.equal(toUtc('2026-12-01', '00:30'), '2026-11-30T23:30:00.000Z');
  assert.equal(formatTime('2026-12-01T23:00:00.000Z'), '00:00');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(isValidDate('2026-02-30'), false);
  assert.equal(formatDuration(285), '4 h 45 min');
});

test('overnight trips arrive on the next day', () => {
  const trip = tripsFor('yaounde', 'ngaoundere', '2026-12-05')
    .find((item) => item.id.endsWith('1930'));
  assert.equal(localDate(trip.departure), '2026-12-05');
  assert.equal(localDate(trip.arrival), '2026-12-06');
});

test('search rejects invalid values', () => {
  const now = '2026-12-01T10:00:00.000Z';
  const valid = { from: 'douala', to: 'yaounde', date: '2026-12-01', passengers: 9 };
  assert.deepEqual(searchErrors(valid, now), {});
  assert.ok(searchErrors({ ...valid, to: 'douala' }, now).to);
  assert.ok(searchErrors({ ...valid, date: '2026-11-30' }, now).date);
  assert.ok(searchErrors({ ...valid, passengers: 10 }, now).passengers);
  assert.ok(searchErrors({ ...valid, passengers: 1.5 }, now).passengers);
});

test('the minimum is 1 passenger', () => {
  const now = '2026-12-01T10:00:00.000Z';
  const search = { from: 'douala', to: 'yaounde', date: '2026-12-01' };
  assert.deepEqual(searchErrors({ ...search, passengers: 1 }, now), {});
  assert.ok(searchErrors({ ...search, passengers: 0 }, now).passengers);
  for (const value of ['', 'passengers=0', 'passengers=-1', 'passengers=10', 'passengers=two']) {
    assert.equal(readPassengers(new URLSearchParams(value)), 1, value);
  }
  assert.equal(readPassengers(new URLSearchParams('passengers=2')), 2);
});

test('seat wording matches the number of seats', () => {
  assert.equal(seatWord(1), 'seat');
  assert.equal(seatWord(2), 'seats');
  assert.equal(seatList(['4']), 'Seat 4');
  assert.equal(seatList(['4', '5']), 'Seats 4 and 5');
});

test('seats are described by where they are', () => {
  assert.equal(describeSeats(layouts.classic, ['1']), '1 (window)');
  assert.equal(describeSeats(layouts.classic, ['3', '4']), '3 (aisle) and 4 (middle)');
});

test('shared details leave out personal information', () => {
  const [trip] = tripsFor('douala', 'yaounde', '2026-12-05');
  const booking = {
    reference: 'TH-ABC234',
    status: 'reserved',
    trip,
    seats: ['3'],
    total: 5250,
    paymentDeadline: '2026-12-04T10:00:00.000Z',
    contact: { name: 'Secret Name', phone: '677123456', email: 'secret@example.com' },
  };
  const unpaid = shareText(booking);
  for (const text of ['Douala to Yaoundé', 'Seat 3', 'TH-ABC234', 'Payment due: 5,250 XAF', 'Preview only']) {
    assert.ok(unpaid.includes(text), text);
  }
  for (const text of Object.values(booking.contact)) assert.ok(!unpaid.includes(text), text);
  const paid = shareText({ ...booking, status: 'paid' });
  assert.ok(paid.includes('Payment recorded') && !paid.includes('Payment due'));
});

test('trips can be filtered and sorted', () => {
  const trips = tripsFor('douala', 'yaounde', '2026-12-05');
  const vip = filterTrips(trips, { travelClass: ['VIP'] });
  assert.ok(vip.length > 0 && vip.every((trip) => trip.travelClass === 'VIP'));
  assert.equal(filterTrips(trips, { travelClass: ['VIP', 'Classic'] }).length, trips.length);
  assert.equal(filterTrips(trips, {}).length, trips.length);
  const late = filterTrips(trips, { dayPart: ['evening', 'night'] });
  assert.deepEqual(late.map((trip) => formatTime(trip.departure)), ['17:30', '22:00']);
  const cheap = filterTrips(trips, { maxPrice: '5000' });
  assert.ok(cheap.length > 0 && cheap.every((trip) => trip.seatPrice <= 5000));
  const prices = filterTrips(trips, { sort: 'price' }).map((trip) => trip.seatPrice);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
});

test('each time belongs to one part of the day, and night crosses midnight', () => {
  const expected = {
    '04:59': 'night', '05:00': 'morning', '11:59': 'morning', '12:00': 'afternoon',
    '16:59': 'afternoon', '17:00': 'evening', '20:59': 'evening', '21:00': 'night', '00:00': 'night',
  };
  for (const [time, part] of Object.entries(expected)) {
    assert.equal(dayPartOf(toUtc('2026-12-05', time)), part, time);
  }
});

test('layouts have unique seats, and arrow keys cross the aisle', () => {
  const seats = buildSeats(layouts.classic);
  assert.equal(seats.length, 66);
  assert.equal(buildSeats(layouts.vip).length, 34);
  assert.equal(new Set(seats.map((seat) => `${seat.row}:${seat.track}`)).size, 66);
  assert.equal(neighbour(seats, seats[1], 0, 1).id, '3');
  assert.equal(neighbour(seats, seats[0], 1, 0).id, '6');
  assert.equal(neighbour(seats, seats[0], -1, 0), undefined);
});

test('return paths stay inside the site', () => {
  assert.equal(safeNext('/trips/a?seats=1'), '/trips/a?seats=1');
  const unsafe = [
    '//evil.example', '/\\evil.example', '/\t/evil.example',
    'https://evil.example', 'javascript:alert(1)', null,
  ];
  for (const path of unsafe) assert.equal(safeNext(path), '/bookings');
});

test('phone numbers can be local or international', () => {
  for (const phone of ['677 123 456', '+237 677 123 456', '+33 6 12 34 56 78']) {
    assert.equal(phoneError(phone), '', phone);
  }
  for (const phone of ['', '12345', '+237 123']) assert.ok(phoneError(phone), phone);
});

test('bookings are grouped by status and departure', () => {
  const make = (status, departure) => ({ status, trip: { departure } });
  const groups = groupBookings([
    make('paid', '2026-12-04T00:00:00.000Z'),
    make('reserved', '2026-12-06T00:00:00.000Z'),
    make('cancelled', '2026-12-06T00:00:00.000Z'),
    make('expired', '2026-12-04T00:00:00.000Z'),
  ], '2026-12-05T00:00:00.000Z');
  assert.equal(groups.past[0].status, 'paid');
  assert.equal(groups.upcoming[0].status, 'reserved');
  assert.equal(groups.cancelled.length, 1);
  assert.equal(groups.expired.length, 1);
});
