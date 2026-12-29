// @vitest-environment jsdom
import assert from 'node:assert/strict';
import { beforeEach, test } from 'vitest';
import * as admin from '../src/api/admin.js';
import * as agency from '../src/api/agency.js';
import * as company from '../src/api/company.js';
import { devPassword } from '../src/api/devAccounts.js';
import * as api from '../src/api/mock.js';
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
const search = {
  from: 'douala', to: 'yaounde', date: addDays(localDate(), 3), passengers: 1,
};
const newAgency = {
  name: 'New Lines', paymentEn: 'Pay here', paymentFr: 'Payez ici', staffName: 'First Staff', email: 'first@example.com',
};
const pdf = () => new File(['x'.repeat(10)], 'registration.pdf', { type: 'application/pdf' });

/** The sample passenger applies; returns the application's ID in the admin's list. */
async function apply({ withDocument = true } = {}) {
  await signIn('traveler@example.com');
  await api.applyAsOperator({
    companyName: 'Coastal Lines', email: 'ops@example.com', phone: '677123456', city: 'Kribi', description: 'Kribi to Douala',
  });
  if (withDocument) await company.addCompanyDocument('business_registration', pdf());
  await signIn('admin@example.com');
  const { items: [found] } = await admin.listAdminOperators({ status: 'pending' });
  return found.id;
}

beforeEach(async () => {
  store.clear();
  await signIn('admin@example.com');
});

test('only admins can use admin functions', async () => {
  for (const email of ['traveler@example.com', 'agency@example.com']) {
    await signIn(email);
    await assert.rejects(admin.listAdminUsers(), hasCode('FORBIDDEN'));
    await assert.rejects(admin.suspendOperator('demo-2', 'Complaints'), hasCode('FORBIDDEN'));
    await assert.rejects(admin.listAuditLog(), hasCode('FORBIDDEN'));
  }
});

test('an application with documents is approved, and the applicant runs the new operator', async () => {
  const id = await apply();
  const review = await admin.getAdminOperator(id);
  assert.equal(review.status, 'pending');
  assert.equal(review.owner.email, 'traveler@example.com');
  assert.equal(review.documents.length, 1);
  assert.equal(review.description, 'Kribi to Douala');
  assert.equal((await admin.getAdminOverview()).stats.applications, 1);

  const approved = await admin.approveOperator(id);
  assert.notEqual(approved.id, id);
  assert.equal(approved.status, 'approved');
  assert.equal(approved.staff[0].isOwner, true);
  await assert.rejects(admin.approveOperator(id), hasCode('NOT_FOUND'));

  await signIn('traveler@example.com');
  assert.equal((await api.me()).role, 'operator');
  assert.equal((await company.getCompany()).name, 'Coastal Lines');
  await signIn('admin@example.com');
  assert.equal((await admin.getAdminOverview()).stats.applications, 0);
  const { items } = await admin.listAuditLog({ action: 'operatorApproved' });
  assert.equal(items.length, 1);
  assert.equal(items[0].actorRole, 'admin');
});

test('an application without documents cannot be approved, and a refusal needs a reason', async () => {
  const id = await apply({ withDocument: false });
  await assert.rejects(admin.approveOperator(id), hasCode('DOCUMENTS_REQUIRED'));
  await assert.rejects(admin.rejectOperator(id, 'no'), (error) => error.fields?.reason === 'reason');
  const refused = await admin.rejectOperator(id, 'No transport licence');
  assert.equal(refused.status, 'rejected');
  assert.equal(refused.rejectionReason, 'No transport licence');
  await assert.rejects(admin.approveOperator(id), hasCode('CONFLICT'));

  await signIn('traveler@example.com');
  const mine = await api.getMyApplication();
  assert.equal(mine.status, 'rejected');
});

test('suspension stops new sales but not service to booked passengers', async () => {
  await signIn('agency@example.com');
  const [trip] = await agency.listAgencyTrips(search.date);
  await signIn('admin@example.com');
  await assert.rejects(admin.suspendOperator('demo-1', ''), hasCode('VALIDATION'));
  const suspended = await admin.suspendOperator('demo-1', 'Complaints');
  assert.equal(suspended.status, 'suspended');
  assert.equal(suspended.suspensionReason, 'Complaints');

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
  await assert.rejects(admin.suspendOperator('demo-1', 'Again please'), hasCode('CONFLICT'));
  await admin.reactivateOperator('demo-1');
  assert.ok((await api.searchTrips(search)).some((item) => item.agency.id === 'demo-1'));
  const { log } = await admin.getAdminOverview();
  assert.deepEqual(log.map((entry) => entry.action), ['agencyRestored', 'agencySuspended']);
});

test('the operators list filters by status and search', async () => {
  await apply();
  assert.equal((await admin.listAdminOperators({ status: 'pending' })).total, 1);
  const { items: all } = await admin.listAdminOperators();
  assert.equal(all[0].status, 'pending');
  assert.ok(all.length > 1);
  assert.deepEqual((await admin.listAdminOperators({ search: 'kribi' })).items.map((item) => item.name), ['Coastal Lines']);
});

test('a suspended account cannot sign in, and admins cannot change themselves', async () => {
  const { items, you } = await admin.listAdminUsers({ search: 'traveler@' });
  const [traveler] = items;
  await assert.rejects(admin.setUserStatus(you, 'suspended'), hasCode('OWN_ACCOUNT'));
  const changed = await admin.setUserStatus(traveler.id, 'suspended', 'Fraud');
  assert.equal(changed.status, 'suspended');
  assert.equal((await admin.listAdminUsers({ status: 'suspended' })).total, 1);
  await assert.rejects(signIn(traveler.email), hasCode('ACCOUNT_BLOCKED'));
  await signIn('admin@example.com');
  await admin.setUserStatus(traveler.id, 'active');
  await signIn(traveler.email);
});

test('roles: staff accounts belong to their company, and only a super admin makes admins', async () => {
  const find = async (email) => (await admin.listAdminUsers({ search: email })).items[0];
  const staff = await find('agency@example.com');
  const traveler = await find('traveler@example.com');
  const superAdmin = await find('superadmin@example.com');
  await assert.rejects(admin.setUserRole(staff.id, 'passenger'), hasCode('STAFF_ROLE'));
  await assert.rejects(admin.setUserRole(traveler.id, 'admin'), hasCode('FORBIDDEN'));
  await assert.rejects(admin.setUserStatus(superAdmin.id, 'suspended'), hasCode('FORBIDDEN'));

  await signIn('superadmin@example.com');
  assert.equal((await admin.setUserRole(traveler.id, 'admin')).role, 'admin');
  assert.equal((await admin.listAuditLog({ action: 'roleChanged' })).total, 1);
});

test('admins add staff and agent logins for an open operator, but not passengers', async () => {
  const login = {
    name: 'More Staff', email: 'more@example.com', phone: '677000111', role: 'operator', operatorId: 'demo-2',
  };
  await assert.rejects(admin.addLogin({ ...login, role: 'passenger' }), (error) => error.fields?.role === 'required');
  await assert.rejects(admin.addLogin({ ...login, operatorId: 'nope' }), (error) => error.fields?.operatorId === 'required');
  await assert.rejects(admin.addLogin({ ...login, phone: '' }), (error) => error.fields?.phone === 'phone');
  const added = await admin.addLogin(login);
  assert.equal(added.user.operatorId, 'demo-2');
  assert.ok(added.previewToken);
  await assert.rejects(admin.addLogin({ ...login, email: 'other@example.com' }), (error) => error.fields?.phone === 'phoneUsed');
});

test('the demo still lets admins add an operator with its first login', async () => {
  await assert.rejects(admin.addAgency({ ...newAgency, name: 'demo express' }), hasCode('VALIDATION'));
  await admin.addAgency(newAgency);
  await signIn(newAgency.email);
  const overview = await agency.getAgencyOverview();
  assert.equal(overview.agency.name, 'New Lines');
  assert.deepEqual(await agency.listAgencyBookings(), []);
});

test('the audit log filters by action and by day', async () => {
  await admin.suspendOperator('demo-2', 'Complaints');
  await admin.reactivateOperator('demo-2');
  const today = localDate();
  assert.equal((await admin.listAuditLog()).total, 2);
  assert.equal((await admin.listAuditLog({ action: 'agencySuspended' })).total, 1);
  assert.equal((await admin.listAuditLog({ from: today, to: today })).total, 2);
  assert.equal((await admin.listAuditLog({ from: addDays(today, 1) })).total, 0);
});

test('settings are checked, and only for super admins', async () => {
  await assert.rejects(admin.getPlatformSettings(), hasCode('FORBIDDEN'));
  await assert.rejects(admin.savePlatformSettings('rules', {}), hasCode('FORBIDDEN'));
  await signIn('superadmin@example.com');
  const settings = await admin.getPlatformSettings();
  await assert.rejects(
    admin.savePlatformSettings('rules', { ...settings.rules, refundPercent: 150 }),
    (error) => error.fields?.refundPercent === 'outOfRange',
  );
  const saved = await admin.savePlatformSettings('rules', { ...settings.rules, holdMinutes: 15 });
  assert.equal(saved.rules.holdMinutes, 15);
  assert.ok(saved.updatedAt);
  await assert.rejects(
    admin.savePlatformSettings('templates', {
      ...settings.templates, tripCancelled: { en: '', fr: 'x'.repeat(501) },
    }),
    (error) => error.fields['tripCancelled.en'] === 'message' && error.fields['tripCancelled.fr'] === 'tooLong',
  );
  const secure = await admin.savePlatformSettings('security', { ...settings.security, lockMinutes: 30 });
  assert.equal(secure.security.lockMinutes, 30);
});
