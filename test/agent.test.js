// @vitest-environment jsdom
// The demo's agent dashboard: the agent's own record, counter sales, ticket checks and daily sales.
import assert from 'node:assert/strict';
import { beforeEach, test } from 'vitest';
import * as agency from '../src/api/agency.js';
import * as company from '../src/api/company.js';
import { devPassword } from '../src/api/devAccounts.js';
import * as api from '../src/api/mock.js';
import { addDays, addHours, localDate } from '../src/domain/time.ts';

const KEY = 'transpohub.preview.v2';
const signIn = (email) => api.login({ email, password: devPassword });
const hasCode = (code) => (error) => error.code === code;
const hasField = (name, code) => (error) => error.code === 'VALIDATION' && error.fields[name] === code;
const changeDb = (change) => {
  const db = JSON.parse(localStorage.getItem(KEY));
  change(db);
  localStorage.setItem(KEY, JSON.stringify(db));
};
const customer = { name: 'Counter Customer', phone: '677123456', email: '' };

/** A trip tomorrow, and its first free seats. */
async function tomorrowsTrip(count = 1) {
  const [first] = await agency.listAgencyTrips(addDays(localDate(), 1));
  const { trip } = await agency.getAgencyTrip(first.id);
  const seats = trip.seats.filter((seat) => seat.status === 'free').slice(0, count).map(({ id }) => id);
  return { trip, seats };
}

async function sell(extra = {}, count = 1) {
  const { trip, seats } = await tomorrowsTrip(count);
  return agency.createCounterBooking({
    tripId: trip.id, seats, contact: customer, ...extra,
  });
}

/** Moves a booking's departure, so it can board now. */
const departIn = (reference, hours) => changeDb((db) => {
  db.bookings.find((item) => item.reference === reference).trip.departure = addHours(new Date(), hours);
});

beforeEach(async () => {
  localStorage.clear();
  await signIn('agent@example.com');
});

test('an agent sees their own station, at the head office until given another', async () => {
  const me = await company.getMyAgent();
  assert.equal(me.employeeId, 'DX-014');
  assert.equal(me.operatorName, 'Demo Express');
  assert.equal(me.station.code, 'DOUALA');
  assert.equal(me.status, 'active');

  // The operator's agents page says the same.
  await signIn('agency@example.com');
  const [agent] = await company.listAgents();
  assert.equal(agent.station.id, me.station.id);
  await assert.rejects(company.getMyAgent(), hasCode('FORBIDDEN'));
});

test('a counter sale records how the customer paid', async () => {
  await assert.rejects(sell({ method: 'mtn' }), hasField('receipt', 'receipt'));
  await assert.rejects(sell({ method: 'bitcoin', receipt: 'X1' }), hasField('method', 'paymentMethod'));

  const mobile = await sell({ method: 'mtn', receipt: 'mp-778' });
  assert.equal(mobile.status, 'paid');
  assert.equal(mobile.payment.method, 'mtn');
  assert.equal(mobile.payment.receipt, 'MP-778');
  // A receipt alone is cash, as before.
  const cash = await sell({ receipt: 'R-1' }, 2);
  assert.equal(cash.payment.method, 'cash');
  const later = await sell();
  assert.equal(later.status, 'reserved');
  assert.equal(later.payment, null);

  const sales = await agency.getAgentSales(localDate());
  const mine = sales.transactions.filter(({ reference }) =>
    [mobile.reference, cash.reference].includes(reference));
  assert.equal(mine.length, 2);
  assert.equal(sales.transactions.some(({ reference }) => reference === later.reference), false);
  assert.equal(sales.cash + sales.digital, sales.total);
  assert.ok(sales.digital >= mobile.total);
  assert.ok(sales.bookings >= 3);
  assert.ok(sales.seats >= 4);
});

test('daily sales count only the signed-in agent’s payments, on the chosen day', async () => {
  const sale = await sell({ method: 'cash', receipt: 'R-9' });
  assert.ok((await agency.getAgentSales(localDate())).transactions.some((item) => item.reference === sale.reference));
  assert.deepEqual((await agency.getAgentSales(addDays(localDate(), -40))).transactions, []);
  await assert.rejects(agency.getAgentSales('2026-13-01'), hasField('date', 'date'));

  // The manager did not take this payment.
  await signIn('agency@example.com');
  const theirs = await agency.getAgentSales(localDate());
  assert.equal(theirs.transactions.some((item) => item.reference === sale.reference), false);
});

test('a ticket check says whether the passenger may board, in the backend’s words', async () => {
  assert.equal((await agency.verifyTicket('TH')).result, 'invalid_code');
  const unknown = await agency.verifyTicket('TH-ZZZZZZ');
  assert.equal(unknown.result, 'not_found');
  assert.equal(unknown.ticket, null);

  const unpaid = await sell();
  const notPaid = await agency.verifyTicket(unpaid.reference);
  assert.equal(notPaid.result, 'booking_not_valid');
  assert.equal(notPaid.valid, false);
  assert.equal(notPaid.ticket.paid, false);

  // Tomorrow's paid ticket is genuine, but boarding opens three hours before.
  const paid = await sell({ method: 'cash', receipt: 'R-2' });
  const early = await agency.verifyTicket(` ${paid.reference.toLowerCase()} `);
  assert.equal(early.result, 'too_early');
  assert.equal(early.valid, true);
  assert.equal(early.canBoard, false);
  assert.equal(early.opensAt, addHours(paid.trip.departure, -3));
  assert.equal((await agency.boardTicket(paid.reference)).boardedNow, false);
  assert.equal((await agency.getAgencyBooking(paid.reference)).boarded, false);

  departIn(paid.reference, 1);
  assert.equal((await agency.verifyTicket(paid.reference, 'another-trip')).result, 'wrong_trip');
  const ready = await agency.verifyTicket(paid.reference, paid.trip.id);
  assert.equal(ready.result, 'ok');
  assert.equal(ready.canBoard, true);
  assert.equal(ready.ticket.passenger, 'Counter Customer');
  assert.equal(ready.ticket.paymentMethod, 'cash');

  const boarded = await agency.boardTicket(paid.reference, paid.trip.id);
  assert.equal(boarded.boardedNow, true);
  assert.ok(boarded.ticket.boardedAt);
  // A second scan of the same ticket is refused.
  const again = await agency.verifyTicket(paid.reference);
  assert.equal(again.result, 'used');
  assert.equal(again.valid, false);
  assert.equal((await agency.boardTicket(paid.reference)).boardedNow, false);
  const history = (await agency.getAgencyBooking(paid.reference)).history.map(({ action }) => action);
  assert.ok(history.includes('boarded'));
});

test('cancelled, late and other companies’ tickets are refused', async () => {
  const paid = await sell({ method: 'orange', receipt: 'OM-1' });
  departIn(paid.reference, -13);
  assert.equal((await agency.verifyTicket(paid.reference)).result, 'too_late');

  const other = await sell({ method: 'cash', receipt: 'R-3' });
  changeDb((db) => {
    db.bookings.find((item) => item.reference === other.reference).trip.agency.id = 'someone-else';
  });
  assert.equal((await agency.verifyTicket(other.reference)).result, 'not_found');

  const cancelled = await sell();
  await agency.cancelAgencyBooking(cancelled.reference, {});
  assert.equal((await agency.verifyTicket(cancelled.reference)).result, 'cancelled');
});

test('a deactivated agent can no longer check tickets', async () => {
  await signIn('agency@example.com');
  const [agent] = await company.listAgents();
  await company.setAgentStatus(agent.id, 'inactive');
  // The session of an agent who was already signed in stops working too.
  changeDb((db) => { db.sessionUserId = agent.id; });
  await assert.rejects(agency.verifyTicket('TH-ZZZZZZ'), hasCode('FORBIDDEN'));
});
