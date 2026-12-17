import assert from 'node:assert/strict';
import { beforeEach, test } from 'vitest';
import * as agency from '../src/api/agency.js';
import * as checkout from '../src/api/checkout.js';
import { devPassword } from '../src/api/devAccounts.js';
import * as fleet from '../src/api/fleet.js';
import * as api from '../src/api/mock.js';
import { weeklyClash } from '../src/domain/fleet.ts';
import { addDays, localDate } from '../src/domain/time.ts';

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
const date = addDays(localDate(), 3);
const search = {
  from: 'douala', to: 'yaounde', date, passengers: 1,
};

beforeEach(async () => {
  store.clear();
  await signIn('agency@example.com');
});

const ownTrip = async () => (await agency.listAgencyTrips(date))
  .find((trip) => trip.from.id === 'douala' && trip.to.id === 'yaounde');

async function addBooking(seat) {
  const { id } = await ownTrip();
  const { trip } = await agency.getAgencyTrip(id);
  const free = trip.seats.filter((item) => item.status === 'free').map((item) => item.id);
  const booking = await agency.createCounterBooking({
    tripId: id,
    seats: [seat(free)],
    contact: { name: 'Walk In', phone: '677123456', email: '' },
  });
  return { booking, trip };
}

const night = {
  days: [1], time: '22:00', durationMinutes: 300, since: '', until: '',
};

test('weekly clashes cross midnight and the end of the week, and respect dates', () => {
  assert.ok(weeklyClash(night, { ...night, days: [2], time: '02:00' }));
  assert.ok(weeklyClash({ ...night, days: [6] }, { ...night, days: [0], time: '01:00' }));
  assert.ok(!weeklyClash(night, { ...night, days: [2], time: '03:00' }));
  assert.ok(!weeklyClash({ ...night, until: '2027-01-01' }, { ...night, since: '2027-01-01' }));
});

test('sample schedules never double-book a bus or driver, and keep the sample trip IDs', async () => {
  const { schedules } = await fleet.getFleet();
  for (const [index, a] of schedules.entries()) {
    for (const b of schedules.slice(index + 1).filter((other) => weeklyClash(a, other))) {
      assert.notEqual(a.busId, b.busId);
      assert.ok(!a.driverIds.some((id) => b.driverIds.includes(id)));
    }
  }
  assert.equal((await ownTrip()).id, `douala-yaounde-${date.replaceAll('-', '')}-0600`);
});

test('travelers cannot manage the fleet', async () => {
  await signIn('traveler@example.com');
  await assert.rejects(fleet.getFleet(), hasCode('FORBIDDEN'));
  await assert.rejects(fleet.cancelTrip('x', { reason: 'x' }), hasCode('FORBIDDEN'));
});

test('a new route and price reach travelers, and a busy bus is refused', async () => {
  const bus = await fleet.saveBus({ plate: 'new-1', travelClass: 'vip' });
  const driver = await fleet.saveDriver({ name: 'New Driver', phone: '677000999', licence: 'L1' });
  const schedule = {
    from: 'kribi',
    to: 'buea',
    time: '09:00',
    days: [0, 1, 2, 3, 4, 5, 6],
    durationMinutes: 240,
    price: 4321,
    busId: bus.id,
    driverIds: [driver.id],
  };
  await fleet.addSchedule(schedule);
  await assert.rejects(fleet.addSchedule({ ...schedule, time: '10:00' }), hasCode('BUS_BUSY'));
  const [found] = await api.searchTrips({ ...search, from: 'kribi', to: 'buea' });
  assert.equal(found.seatPrice, 4321);
  assert.equal(found.travelClass, 'vip');
});

test('a smaller bus marks passengers whose seats are gone until staff reseat them', async () => {
  const { booking, trip } = await addBooking((free) => free.at(-1));
  const { buses } = await fleet.getFleet();
  const spare = buses.filter((bus) => bus.travelClass === 'vip').at(-1);
  await fleet.changeTrip(trip.id, { time: '06:00', busId: spare.id, driverIds: trip.driverIds });
  assert.equal((await agency.getAgencyBooking(booking.reference)).needsSeats, true);
  const { trip: changed } = await agency.getAgencyTrip(trip.id, booking.reference);
  const seat = changed.seats.find((item) => item.status === 'free').id;
  const moved = await agency.moveBooking(booking.reference, { tripId: trip.id, seats: [seat] });
  assert.equal(moved.needsSeats, false);
});

test('after a cancelled trip, a traveler can take another trip or a refund', async () => {
  await fleet.getFleet();
  await signIn('traveler@example.com');
  const trips = await api.searchTrips(search);
  const trip = trips.find((item) => item.agency.id === 'demo-1');
  const { reference, total } = await api.createBooking({
    tripId: trip.id,
    seats: [trip.seats.find((seat) => seat.status === 'free').id],
    contact: { name: 'Ada', phone: '677123456', email: 'a@example.com' },
    expectedTotal: Math.round(trip.seatPrice * (1 + trip.feeRate)),
  }, 'key');
  const payment = await checkout.startPayment(reference, { method: 'card' });
  await checkout.previewSettlePayment(payment.id, 'successful');

  await signIn('agency@example.com');
  await assert.rejects(fleet.cancelTrip(trip.id, {}), hasCode('VALIDATION'));
  await fleet.cancelTrip(trip.id, { reason: 'Broken bus' });

  await signIn('traveler@example.com');
  assert.ok(!(await api.searchTrips(search)).some((item) => item.id === trip.id));
  const saved = store.get('transpohub.preview.v2');
  const [next] = await api.listReplacementTrips(reference);
  const seats = [next.seats.find((seat) => seat.status === 'free').id];
  const moved = await api.chooseReplacement(reference, { tripId: next.id, seats });
  assert.equal(moved.total, total);
  assert.equal(moved.tripCancelled, false);

  store.set('transpohub.preview.v2', saved);
  assert.equal((await api.refundCancelledTrip(reference)).status, 'cancelled');
  await signIn('agency@example.com');
  assert.equal((await agency.getAgencyBooking(reference)).refundDue, true);
});

test('a stopped schedule still runs its booked trips', async () => {
  const { trip } = await addBooking((free) => free[0]);
  await fleet.stopSchedule(trip.scheduleId);
  assert.ok((await agency.getAgencyTrip(trip.id)).passengers.length);
  const later = await agency.listAgencyTrips(addDays(localDate(), 20));
  assert.ok(!later.some((item) => item.scheduleId === trip.scheduleId));
});
