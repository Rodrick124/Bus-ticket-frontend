// The demo API enforces the same role rules as the backend, so the dashboards can be reviewed
// with each role.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'vitest';
import * as admin from '../src/api/admin.js';
import * as agency from '../src/api/agency.js';
import { devPassword } from '../src/api/devAccounts.js';
import * as fleet from '../src/api/fleet.js';
import * as api from '../src/api/mock.js';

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

beforeEach(() => store.clear());

test('agents sell and board, but do not change the fleet', async () => {
  await signIn('agent@example.com');
  assert.ok((await agency.listAgencyBookings()).length > 0);
  assert.ok(await fleet.getFleet());
  await assert.rejects(fleet.saveBus({ plate: 'LT 123 AB', seats: 70 }), hasCode('FORBIDDEN'));
  await assert.rejects(fleet.stopSchedule('any'), hasCode('FORBIDDEN'));
});

test('passengers cannot open staff or admin data', async () => {
  await signIn('traveler@example.com');
  await assert.rejects(agency.listAgencyBookings(), hasCode('FORBIDDEN'));
  await assert.rejects(admin.getAdminOverview(), hasCode('FORBIDDEN'));
});

test('only a super admin adds admins', async () => {
  const login = {
    name: 'New Admin', email: 'new-admin@example.com', phone: '677000222', role: 'admin', operatorId: '',
  };
  await signIn('admin@example.com');
  await assert.rejects(admin.addLogin(login), (error) => error.fields?.role === 'required');
  await signIn('superadmin@example.com');
  assert.equal((await admin.addLogin(login)).user.role, 'admin');
});

test('saved data with the old role names still works', async () => {
  await signIn('traveler@example.com');
  const saved = JSON.parse(store.get('transpohub.preview.v2'));
  for (const user of saved.users) {
    if (user.role === 'passenger') user.role = 'traveler';
    if (user.role === 'operator') user.role = 'agency';
  }
  store.set('transpohub.preview.v2', JSON.stringify(saved));
  assert.equal((await api.me()).role, 'passenger');
  assert.equal((await signIn('agency@example.com')).role, 'operator');
});

test('a passenger applies once to become an operator', async () => {
  await signIn('traveler@example.com');
  assert.equal(await api.getMyApplication(), null);
  const form = {
    companyName: 'Coastal Lines', email: 'ops@example.com', phone: '677123456', city: 'Kribi',
    description: '', registrationNumber: '',
  };
  await assert.rejects(api.applyAsOperator({ ...form, city: '' }), hasCode('VALIDATION'));
  const application = await api.applyAsOperator(form);
  assert.equal(application.status, 'pending');
  assert.deepEqual(await api.getMyApplication(), application);
  await assert.rejects(api.applyAsOperator(form), hasCode('CONFLICT'));

  await signIn('agency@example.com');
  await assert.rejects(api.applyAsOperator(form), hasCode('FORBIDDEN'));
});
