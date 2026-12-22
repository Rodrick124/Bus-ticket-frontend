// @vitest-environment jsdom
// The demo's company profile, documents, stations, staff, agents and seat plans.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'vitest';
import * as agency from '../src/api/agency.js';
import * as company from '../src/api/company.js';
import { devPassword } from '../src/api/devAccounts.js';
import * as fleet from '../src/api/fleet.js';
import * as api from '../src/api/mock.js';
import {
  buildSeats, customLayout, layoutErrors, layouts, sellableCount,
} from '../src/domain/layouts.ts';
import { addDays, localDate } from '../src/domain/time.ts';
import { toCsv } from '../src/services/download.ts';

const KEY = 'transpohub.preview.v2';
const signIn = (email) => api.login({ email, password: devPassword });
const hasCode = (code) => (error) => error.code === code;
const hasField = (name, code) => (error) => error.code === 'VALIDATION' && error.fields[name] === code;
const changeDb = (change) => {
  const db = JSON.parse(localStorage.getItem(KEY));
  change(db);
  localStorage.setItem(KEY, JSON.stringify(db));
};
const pdf = (size = 10) => new File(['x'.repeat(size)], 'registration.pdf', { type: 'application/pdf' });

const details = {
  name: 'Demo Express',
  description: 'Coaches every hour.',
  email: 'contact@example.com',
  phone: '677000010',
  street: '',
  city: 'Douala',
  region: 'Littoral',
  registrationNumber: 'RC/DLA/2020/B/1',
  taxId: '',
};

const station = {
  name: 'Demo Express Akwa', code: 'dla-akwa', type: 'agency', city: 'Douala', region: '', address: '', phone: '',
};

const person = (name, email, phone) => ({ name, email, phone });

beforeEach(async () => {
  localStorage.clear();
  await signIn('agency@example.com');
});

test('staff edit their company, but not the name of an approved one', async () => {
  const before = await company.getCompany();
  assert.equal(before.status, 'approved');
  assert.equal(before.isOwner, true);

  const saved = await company.saveCompany(details);
  assert.equal(saved.region, 'Littoral');
  assert.equal((await company.getCompany()).registrationNumber, 'RC/DLA/2020/B/1');

  await assert.rejects(company.saveCompany({ ...details, name: 'New Name' }), hasField('name', 'nameLocked'));
  await assert.rejects(company.saveCompany({ ...details, email: 'nope' }), hasField('email', 'email'));
});

test('documents: allowed files only, and an approved company keeps its papers', async () => {
  const added = await company.addCompanyDocument('business_registration', pdf());
  assert.equal(added.documents.length, 1);
  assert.equal(added.documents[0].name, 'registration.pdf');
  assert.ok(!('data' in added.documents[0]));

  const { blob, name } = await company.openCompanyDocument(added.documents[0].id);
  assert.equal(name, 'registration.pdf');
  assert.equal(blob.size, 10);

  const text = new File(['x'], 'notes.txt', { type: 'text/plain' });
  await assert.rejects(company.addCompanyDocument('other', text), hasCode('DOCUMENT_TYPE'));
  await assert.rejects(company.addCompanyDocument('other', pdf(2 * 1024 * 1024)), hasCode('FILE_TOO_LARGE'));
  await assert.rejects(company.addCompanyDocument('', pdf()), hasField('type', 'documentType'));
  await assert.rejects(company.removeCompanyDocument(added.documents[0].id), hasCode('FORBIDDEN'));
});

test('an applicant adds and removes documents, and sends a refused application again', async () => {
  await signIn('traveler@example.com');
  await api.applyAsOperator({
    companyName: 'Fresh Lines', email: 'fresh@example.com', phone: '677000020', city: 'Bafoussam',
    description: '', registrationNumber: '',
  });
  const application = await company.getCompany();
  assert.equal(application.status, 'pending');
  assert.equal(application.name, 'Fresh Lines');

  const withPaper = await company.addCompanyDocument('transport_license', pdf());
  const empty = await company.removeCompanyDocument(withPaper.documents[0].id);
  assert.equal(empty.documents.length, 0);
  await assert.rejects(company.resubmitApplication(), hasCode('CONFLICT'));

  changeDb((db) => Object.assign(db.applications[0], { status: 'rejected', rejectionReason: 'Add a licence.' }));
  assert.equal((await company.getCompany()).rejectionReason, 'Add a licence.');
  const again = await company.resubmitApplication();
  assert.equal(again.status, 'pending');
  assert.equal(again.rejectionReason, null);
  // Applicants have no stations or staff yet.
  await assert.rejects(company.listStaff(), hasCode('FORBIDDEN'));
});

test('stations have unique codes, and one with active agents stays', async () => {
  const sample = await company.listOwnStations();
  assert.ok(sample.some((item) => item.code === 'DOUALA' && item.status === 'active'));

  const added = await company.saveStation(station);
  assert.equal(added.code, 'DLA-AKWA');
  await assert.rejects(company.saveStation(station), hasField('code', 'codeUsed'));
  await assert.rejects(company.saveStation({ ...station, code: 'a' }), hasField('code', 'stationCode'));
  const renamed = await company.saveStation({ ...station, name: 'Akwa' }, added.id);
  assert.equal(renamed.name, 'Akwa');

  await company.createAgent({
    ...person('Counter One', 'one@example.com', '677000031'), employeeId: '', stationId: added.id,
  });
  await assert.rejects(company.archiveStation(added.id), hasCode('IN_USE'));
  const closed = await company.setStationStatus(added.id, 'inactive');
  assert.equal(closed.status, 'inactive');
  await assert.rejects(
    company.createAgent({ ...person('Two', 'two@example.com', '677000032'), employeeId: '', stationId: added.id }),
    hasField('stationId', 'station'),
  );
});

test('only the owner manages staff, and removed staff cannot sign in', async () => {
  const added = await company.addStaff(person('Second Manager', 'second@example.com', '677000040'));
  assert.equal(added.isOwner, false);
  await assert.rejects(
    company.addStaff(person('Again', 'second@example.com', '677000041')),
    hasField('email', 'emailUsed'),
  );
  const staff = await company.listStaff();
  assert.deepEqual(staff.map((item) => [item.isOwner, item.isYou]), [[true, true], [false, false]]);
  await assert.rejects(company.removeStaff(staff[0].id), hasCode('CONFLICT'));

  // The new manager runs the company, but does not add staff.
  changeDb((db) => { db.users.find((user) => user.email === 'second@example.com').verified = true; });
  await signIn('second@example.com');
  assert.equal((await company.getCompany()).isOwner, false);
  await assert.rejects(company.addStaff(person('Third', 'third@example.com', '677000042')), hasCode('FORBIDDEN'));

  await signIn('agency@example.com');
  await company.removeStaff(added.id);
  assert.equal((await company.listStaff()).length, 1);
  await assert.rejects(signIn('second@example.com'), hasCode('ACCOUNT_BLOCKED'));
});

test('agents: unique employee numbers, and a deactivated agent cannot work', async () => {
  const [first] = await company.listOwnStations();
  const agent = await company.createAgent({
    ...person('Desk Agent', 'desk@example.com', '677000050'), employeeId: 'E-1', stationId: first.id,
  });
  assert.deepEqual(agent.station, { id: first.id, name: first.name });
  await assert.rejects(
    company.createAgent({ ...person('Other', 'other@example.com', '677000051'), employeeId: 'E-1', stationId: '' }),
    hasField('employeeId', 'employeeIdUsed'),
  );
  const moved = await company.updateAgent(agent.id, { employeeId: 'E-2', stationId: '' });
  assert.equal(moved.station, null);
  assert.equal(moved.employeeId, 'E-2');

  // The sample agent cannot manage the company.
  await signIn('agent@example.com');
  await assert.rejects(company.listOwnStations(), hasCode('FORBIDDEN'));
  await assert.rejects(company.listAgents(), hasCode('FORBIDDEN'));

  await signIn('agency@example.com');
  const sample = (await company.listAgents()).find((item) => item.email === 'agent@example.com');
  assert.equal((await company.setAgentStatus(sample.id, 'inactive')).status, 'inactive');
  await assert.rejects(signIn('agent@example.com'), hasCode('ACCOUNT_BLOCKED'));
  await company.setAgentStatus(sample.id, 'active');
  await signIn('agent@example.com');
  assert.ok(Array.isArray(await agency.listAgencyBookings()));
});

test('seat plans: own sizes, seats out of use, and booked seats stay', () => {
  const small = customLayout({
    rows: 5, driverSide: 2, doorSide: 2, backBench: false, blocked: ['3', '3', '99'],
  });
  assert.equal(buildSeats(small).length, 20);
  assert.deepEqual(small.blocked, ['3']);
  assert.equal(sellableCount(small), 19);
  assert.equal(buildSeats({ ...small, backBench: true }).length, 21);
  assert.equal(sellableCount(layouts.classic), buildSeats(layouts.classic).length);
  assert.deepEqual(layoutErrors({ rows: 30, driverSide: 0, doorSide: 2 }), {
    rows: 'layoutRows', driverSide: 'layoutSide', doorSide: '',
  });
});

test('a bus seat plan changes its trips, and cannot take away booked seats', async () => {
  const date = addDays(localDate(), 3);
  const trips = await agency.listAgencyTrips(date);
  const { trip } = await agency.getAgencyTrip(trips[0].id);
  const { buses } = await fleet.getFleet();
  const bus = buses.find((item) => item.id === trip.busId);

  await fleet.saveBusLayout(bus.id, {
    rows: 10, driverSide: 2, doorSide: 2, backBench: true, blocked: ['1'],
  });
  const changed = (await agency.getAgencyTrip(trip.id)).trip;
  assert.equal(changed.seats.length, 41);
  assert.equal(changed.seats.find((seat) => seat.id === '1').status, 'unavailable');
  assert.equal(changed.layout.rows, 10);

  const free = changed.seats.find((seat) => seat.status === 'free' && Number(seat.id) > 30);
  const booking = await agency.createCounterBooking({
    tripId: trip.id, seats: [free.id], contact: { name: 'Walk In', phone: '677123456', email: '' },
  });
  await assert.rejects(
    fleet.saveBusLayout(bus.id, { rows: 6, driverSide: 2, doorSide: 2, backBench: true }),
    (error) => error.code === 'SEATS_IN_USE' && error.details.references.includes(booking.reference),
  );
  await assert.rejects(
    fleet.saveBusLayout(bus.id, { rows: 99, driverSide: 2, doorSide: 2, backBench: true }),
    hasField('rows', 'layoutRows'),
  );
  await agency.cancelAgencyBooking(booking.reference, { reason: 'Test' });
  await fleet.resetBusLayout(bus.id);
  assert.equal((await agency.getAgencyTrip(trip.id)).trip.layout, undefined);
});

test('report files: quoted cells, no formulas, and accents Excel can read', async () => {
  const file = toCsv([['Route', 'Paid'], ['Douala, Yaoundé', 5000], ['=SUM(A1)', '-2']]);
  const bytes = new Uint8Array(await file.arrayBuffer());
  assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.equal(await file.text(), 'Route,Paid\r\n"Douala, Yaoundé",5000\r\n\'=SUM(A1),\'-2\r\n');
});
