import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import * as admin from '../src/api/admin.js';
import * as agency from '../src/api/agency.js';
import { devPassword } from '../src/api/devAccounts.js';
import * as api from '../src/api/mock.js';
import { addDays, localDate } from '../src/domain/time.js';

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
const search = {
  from: 'douala', to: 'yaounde', date: addDays(localDate(), 3), passengers: 1,
};
const newAgency = {
  name: 'New Lines', paymentEn: 'Pay here', paymentFr: 'Payez ici', staffName: 'First Staff', email: 'first@example.com',
};

beforeEach(async () => {
  store.clear();
  await signIn('admin@example.com');
});

test('only admins can use admin functions', async () => {
  for (const email of ['traveler@example.com', 'agency@example.com']) {
    await signIn(email);
    await assert.rejects(admin.listAdminUsers(), hasCode('FORBIDDEN'));
    await assert.rejects(admin.setAgencySuspended('demo-2', true, 'x'), hasCode('FORBIDDEN'));
  }
});

test('a new agency and its first login work, and start with nothing', async () => {
  await assert.rejects(admin.addAgency({ ...newAgency, name: 'demo express' }), hasCode('VALIDATION'));
  await assert.rejects(admin.addAgency({ ...newAgency, email: 'agency@example.com' }), hasCode('VALIDATION'));
  await admin.addAgency(newAgency);
  await signIn(newAgency.email);
  const overview = await agency.getAgencyOverview();
  assert.equal(overview.agency.name, 'New Lines');
  assert.equal(overview.stats.departuresToday, 0);
  assert.deepEqual(await agency.listAgencyBookings(), []);
});

test('suspension stops new sales but not service to booked passengers', async () => {
  await signIn('agency@example.com');
  const [trip] = await agency.listAgencyTrips(search.date);
  await signIn('admin@example.com');
  await assert.rejects(admin.setAgencySuspended('demo-1', true), hasCode('VALIDATION'));
  await admin.setAgencySuspended('demo-1', true, 'Complaints');

  assert.ok(!(await api.searchTrips(search)).some((item) => item.agency.id === 'demo-1'));
  await assert.rejects(api.getTrip(trip.id), hasCode('TRIP_NOT_FOUND'));
  await signIn('agency@example.com');
  const { trip: full } = await agency.getAgencyTrip(trip.id);
  await assert.rejects(agency.createCounterBooking({
    tripId: trip.id,
    seats: [full.seats.find((seat) => seat.status === 'free').id],
    contact: { name: 'Walk In', phone: '677123456', email: '' },
  }), hasCode('AGENCY_SUSPENDED'));
  assert.ok((await agency.listAgencyBookings()).length);

  await signIn('admin@example.com');
  await admin.setAgencySuspended('demo-1', false);
  assert.ok((await api.searchTrips(search)).some((item) => item.agency.id === 'demo-1'));
  const { log } = await admin.getAdminOverview();
  assert.deepEqual(log.map((entry) => entry.action), ['agencyRestored', 'agencySuspended']);
});

test('a blocked account cannot sign in, and admins cannot block themselves', async () => {
  const { users, you } = await admin.listAdminUsers();
  const traveler = users.find((user) => user.email === 'traveler@example.com');
  await assert.rejects(admin.setUserBlocked(you, true), hasCode('OWN_ACCOUNT'));
  await admin.setUserBlocked(traveler.id, true);
  await assert.rejects(signIn(traveler.email), hasCode('ACCOUNT_BLOCKED'));
});

test('admins can add staff and admin logins, but not travelers', async () => {
  const login = {
    staffName: 'More Staff', email: 'more@example.com', role: 'agency', agencyId: 'demo-2',
  };
  await assert.rejects(admin.addLogin({ ...login, role: 'traveler' }), hasCode('VALIDATION'));
  await assert.rejects(admin.addLogin({ ...login, agencyId: 'nope' }), hasCode('VALIDATION'));
  assert.equal((await admin.addLogin(login)).user.agencyId, 'demo-2');
});
