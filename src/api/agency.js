// The operator's side of the mock API. Every function checks that operator staff or an agent is
// signed in, and only reaches that operator's trips and bookings. A real server must enforce the
// same rules.
import {
  PERMISSIONS, can, isAdminRole, isStaffRole,
} from '../constants/permissions.ts';
import {
  hasDeparted, holdsSeats, isForced, isReplacementTrip, isSimilarTrip, needsOverride,
  paymentDeadline, priceFor,
} from '../domain/booking.ts';
import { isPassengerCount } from '../domain/search.ts';
import {
  addDays, addHours, isValidDate, localDate, toUtc,
} from '../domain/time.ts';
import {
  emailError, nameError, normalizeEmail, phoneError,
} from '../domain/validation.ts';
import {
  agencies, agenciesIn, routesFor, sampleFleet, tripsFor,
} from './catalog.js';
import { ApiError } from './error.ts';
import {
  cancelAndRefund, currentUser, failOnFields, load, logAdmin, placeBooking, requireTrip, requireUser, respond,
  save, snapshot, uniqueReference,
} from './store.js';

const DUE_SOON_HOURS = 6;

/** How customers pay at the counter. A card payment is only made online. */
export const COUNTER_METHODS = ['cash', 'mtn', 'orange'];

/** Like the backend's BOARDING_WINDOW_MINUTES and LATE_BOARDING_MINUTES. */
const BOARDING_OPENS_HOURS = 3;
const LATE_BOARDING_HOURS = 12;

function agencyTripsOn(db, agencyId, date) {
  return routesFor(db)
    .flatMap((route) => tripsFor(route.from, route.to, date, db))
    .filter((trip) => trip.agency.id === agencyId)
    .sort((a, b) => a.departure.localeCompare(b.departure) || a.id.localeCompare(b.id));
}

const staffBooking = ({ userId, idempotencyKey, requestHash, ...booking }) => ({
  source: 'online', payment: null, boarded: false, refundDue: false, history: [], ...booking,
});

export function record(booking, user, action, details = {}) {
  booking.history = [
    ...(booking.history ?? []),
    { at: new Date().toISOString(), by: user.name, action, ...details },
  ];
}

/** Sample reservations, added when the agency first opens its dashboard. */
function addDemoBookings(db, agencyId) {
  if (db.seeded?.includes(agencyId)) return;
  db.seeded = [...(db.seeded ?? []), agencyId];
  const now = new Date();
  const today = localDate(now);
  // The company's ticket agent sold the counter bookings, so their daily sales have some.
  const agent = db.users.find((item) => item.agencyId === agencyId && item.role === 'agent');
  // [days from today, from, to, seats, status, customer]
  const samples = [
    [-5, 'douala', 'yaounde', 2, 'paid', 'Awa Demo'],
    [-3, 'yaounde', 'douala', 1, 'paid', 'Brice Demo'],
    [-2, 'douala', 'bafoussam', 3, 'cancelled', 'Carine Demo'],
    [-1, 'douala', 'yaounde', 1, 'expired', 'Didier Demo'],
    [0, 'douala', 'yaounde', 2, 'paid', 'Estelle Demo'],
    [0, 'douala', 'yaounde', 1, 'paid', 'Franck Demo'],
    [1, 'douala', 'yaounde', 2, 'reserved', 'Grace Demo'],
    [1, 'douala', 'yaounde', 1, 'paid', 'Herve Demo'],
    [1, 'yaounde', 'douala', 4, 'reserved', 'Ines Demo'],
    [2, 'douala', 'bafoussam', 1, 'reserved', 'Joel Demo'],
    [3, 'douala', 'yaounde', 2, 'paid', 'Karine Demo'],
  ];
  samples.forEach(([days, from, to, count, status, name], index) => {
    const date = addDays(today, days);
    const trip = agencyTripsOn(db, agencyId, date)
      .find((item) => item.from.id === from && item.to.id === to);
    if (!trip) return;
    const open = requireTrip(db, trip.id).seats.filter((seat) => seat.status === 'free');
    if (open.length < count) return;
    const price = priceFor(trip.seatPrice, count, trip.feeRate);
    const createdAt = addHours(now, -index - 1);
    const reference = uniqueReference(db);
    const counter = index % 3 === 0;
    const seller = counter && agent ? agent : { id: null, name: 'Demo staff' };
    db.bookings.push({
      reference,
      userId: null,
      source: counter ? 'counter' : 'online',
      createdById: counter ? seller.id : null,
      trip: snapshot(trip),
      seats: open.slice(0, count).map((seat) => seat.id),
      contact: { name, phone: `6770001${String(index).padStart(2, '0')}`, email: '' },
      ...price,
      status,
      createdAt,
      paymentDeadline: status === 'reserved'
        ? paymentDeadline(trip.departure, now)
        : addHours(createdAt, 1),
      paidAt: status === 'paid' ? createdAt : null,
      payment: status === 'paid'
        ? {
          amount: price.total,
          receipt: `DEMO-${index + 1}`,
          receivedAt: createdAt,
          by: seller.name,
          byId: seller.id,
          method: 'cash',
        }
        : null,
    });
  });
}

const HISTORY = 75;

/** Finished sample bookings from the last five months, for the analytics. */
function addDemoHistory(db, agencyId) {
  if (db.history?.includes(agencyId)) return;
  db.history = [...(db.history ?? []), agencyId];
  const today = localDate();
  const ways = [['douala', 'yaounde'], ['yaounde', 'douala'], ['douala', 'bafoussam']];
  for (let index = 0; index < HISTORY; index += 1) {
    const [from, to] = ways[index % 5 % ways.length];
    const date = addDays(today, -6 - index * 2);
    const own = tripsFor(from, to, date, db).filter((item) => item.agency.id === agencyId);
    const trip = own[index % 7 < 5 ? 0 : own.length - 1];
    if (!trip) continue;
    const status = index % 9 === 4 ? 'cancelled' : index % 11 === 6 ? 'expired' : 'paid';
    const seats = trip.seats.slice(index % 20, (index % 20) + 1 + (index % 4)).map(({ id }) => id);
    const price = priceFor(trip.seatPrice, seats.length, trip.feeRate);
    const createdAt = addHours(trip.departure, -48);
    db.bookings.push({
      reference: uniqueReference(db),
      userId: null,
      source: index % 3 === 0 ? 'counter' : 'online',
      trip: snapshot(trip),
      seats,
      contact: { name: `Past Customer ${index + 1}`, phone: '677000000', email: '' },
      ...price,
      status,
      createdAt,
      paymentDeadline: addHours(createdAt, 12),
      paidAt: status === 'paid' ? createdAt : null,
      payment: status === 'paid'
        ? {
          amount: price.total, receipt: `PAST-${index + 1}`, receivedAt: createdAt, by: 'Demo staff',
        }
        : null,
    });
  }
}

/** Give a sample agency its buses, schedules and reservations, once. */
export function seedAgency(db, agencyId) {
  db.fleets ??= {};
  // A new agency starts empty. Only the sample agencies get sample buses and schedules.
  db.fleets[agencyId] ??= agencies.some((item) => item.id === agencyId)
    ? sampleFleet(agencyId)
    : {
      buses: [], drivers: [], schedules: [], changes: {},
    };
  addDemoBookings(db, agencyId);
  addDemoHistory(db, agencyId);
}

/**
 * The signed-in staff member and their agency's data. With a permission, only staff whose role has
 * it get through: agents sell tickets and board passengers, but do not change the fleet or trips.
 */
export function open(permission) {
  const db = load();
  const user = requireUser(db);
  const inactiveAgent = user.role === 'agent' && user.agentStatus === 'inactive';
  if (!isStaffRole(user.role) || inactiveAgent || (permission && !can(user, permission))) {
    throw new ApiError('FORBIDDEN', 'Your account cannot do this.');
  }
  seedAgency(db, user.agencyId);
  save(db);
  const bookings = db.bookings.filter((item) => item.trip.agency.id === user.agencyId);
  return {
    db, user: currentUser(db), bookings, fleet: db.fleets[user.agencyId],
  };
}

function findBooking(bookings, reference) {
  const wanted = (reference ?? '').trim().toUpperCase();
  const booking = bookings.find((item) => item.reference === wanted);
  if (!booking) {
    throw new ApiError('BOOKING_NOT_FOUND', 'Your agency has no booking with this reference.');
  }
  return booking;
}

/** An admin works on any agency's bookings and trips. Staff only reach their own. */
function openAgency(agencyId) {
  const db = load();
  const user = requireUser(db);
  if (!isAdminRole(user.role)) {
    const staff = open();
    return { ...staff, agencyId: staff.user.agencyId };
  }
  return {
    db, user, agencyId, bookings: db.bookings.filter((item) => item.trip.agency.id === agencyId),
  };
}

function openBooking(reference) {
  const db = load();
  const isAdmin = isAdminRole(requireUser(db).role);
  const context = openAgency(isAdmin ? findBooking(db.bookings, reference).trip.agency.id : null);
  // Take the booking from the same copy of the data that will be saved.
  return { ...context, booking: findBooking(context.bookings, reference) };
}

/** Admins must always say why. Their changes also go in the admin log. */
function requireReason(user, reason) {
  failOnFields({ reason: isAdminRole(user.role) && !reason?.trim() ? 'reason' : '' });
}

function note(db, user, booking, action, details) {
  record(booking, user, action, details);
  if (isAdminRole(user.role)) logAdmin(db, user, action, `${booking.reference} ${details?.reason ?? ''}`.trim());
}

function agencyTrip(db, agencyId, id, ignore) {
  const trip = requireTrip(db, id, ignore);
  if (trip.agency.id !== agencyId) {
    throw new ApiError('TRIP_NOT_FOUND', 'Your agency has no trip like this.');
  }
  return trip;
}

function requireActive(booking) {
  if (!holdsSeats(booking.status)) {
    throw new ApiError('INVALID_STATUS', 'This booking is cancelled or expired.');
  }
}

function tripSummary(trip, bookings) {
  const active = bookings.filter((item) => item.trip.id === trip.id && holdsSeats(item.status));
  const seatsOf = (list) => list.reduce((sum, item) => sum + item.seats.length, 0);
  return {
    ...snapshot(trip),
    booked: seatsOf(active),
    boarded: seatsOf(active.filter((item) => item.boarded)),
  };
}

export async function getAgencyOverview() {
  const { db, user, bookings } = open();
  const now = new Date();
  const today = localDate(now);
  const todays = agencyTripsOn(db, user.agencyId, today).filter((trip) => !trip.cancelled);
  const upcoming = [...todays, ...agencyTripsOn(db, user.agencyId, addDays(today, 1))]
    .filter((trip) => !trip.cancelled && !hasDeparted(trip, now))
    .map((trip) => tripSummary(trip, bookings));
  // Trips with passengers matter most. Show those first, then fill with the next departures.
  const nextDepartures = [
    ...upcoming.filter((trip) => trip.booked),
    ...upcoming.filter((trip) => !trip.booked),
  ].slice(0, 4).sort((a, b) => a.departure.localeCompare(b.departure));
  const active = bookings.filter((item) => holdsSeats(item.status) && !hasDeparted(item.trip, now));
  const soon = addHours(now, DUE_SOON_HOURS);
  return respond({
    agency: agenciesIn(db).find((item) => item.id === user.agencyId),
    stats: {
      departuresToday: todays.length,
      reservations: active.length,
      awaitingPayment: active.filter((item) => item.status === 'reserved').length,
      cancelled: bookings.filter((item) => item.status === 'cancelled').length,
    },
    nextDepartures,
    dueSoon: active
      .filter((item) => item.status === 'reserved' && item.paymentDeadline <= soon)
      .map(staffBooking),
    refunds: bookings.filter((item) => item.refundDue).map(staffBooking),
    needSeats: active.filter((item) => item.needsSeats).map(staffBooking),
    awaitingChoice: bookings
      .filter((item) => item.tripCancelled && holdsSeats(item.status))
      .map(staffBooking),
  });
}

export async function listAgencyBookings() {
  const { bookings } = open();
  return respond(bookings.map(staffBooking));
}

export async function getAgencyBooking(reference) {
  return respond(staffBooking(openBooking(reference).booking));
}

/** `forAgency` is only used by admins. */
export async function listAgencyTrips(date, forAgency) {
  const { db, agencyId, bookings } = openAgency(forAgency);
  failOnFields({ date: isValidDate(date) ? '' : 'date' });
  return respond(agencyTripsOn(db, agencyId, date).map((trip) => tripSummary(trip, bookings)));
}

/** One trip with its seats and passenger list. `ignore` frees a booking's seats, for moving it. */
export async function getAgencyTrip(id, ignore) {
  const forAgency = ignore ? load().bookings.find((item) => item.reference === ignore)?.trip.agency.id : null;
  const { db, agencyId, bookings } = openAgency(forAgency);
  const trip = agencyTrip(db, agencyId, id, ignore);
  return respond({
    trip,
    passengers: bookings
      .filter((item) => item.trip.id === id && holdsSeats(item.status))
      .sort((a, b) => Number(a.seats[0]) - Number(b.seats[0]))
      .map(staffBooking),
    createdAt: new Date().toISOString(),
  });
}

/** `receivedAt` is Cameroon time, as YYYY-MM-DDTHH:mm. */
export async function recordPayment(reference, {
  amount, receipt, receivedAt, method = 'cash', reason = '',
}) {
  const {
    db, user, bookings, booking,
  } = openBooking(reference);
  requireReason(user, reason);
  const payment = checkPayment(booking, bookings, user, {
    amount, receipt, receivedAt, method,
  });
  if (booking.status === 'paid' || booking.status === 'cancelled') {
    throw new ApiError('INVALID_STATUS', 'Only an unpaid reservation can be paid.');
  }
  // An expired booking has released its seats, so TranspoHub has to review the payment.
  if (booking.status === 'expired' || payment.receivedAt > booking.paymentDeadline) {
    throw new ApiError('LATE_PAYMENT', 'This payment arrived after the deadline.');
  }
  if (booking.tripCancelled) {
    throw new ApiError('TRIP_CANCELLED', 'This trip is cancelled. Move or cancel the booking.');
  }
  booking.status = 'paid';
  booking.paidAt = new Date().toISOString();
  booking.payment = payment;
  note(db, user, booking, 'paid', { reason: reason.trim() });
  save(db);
  return respond(staffBooking(booking));
}

/**
 * A receipt must be complete, equal the amount due and be new to the agency. For mobile money, the
 * receipt is the transaction number.
 */
export function checkPayment(booking, bookings, user, {
  amount, receipt, receivedAt, method = 'cash',
}) {
  const [date, time] = (receivedAt ?? '').split('T');
  const received = isValidDate(date) && /^\d\d:\d\d$/.test(time ?? '') ? toUtc(date, time) : null;
  const number = (receipt ?? '').trim().toUpperCase();
  failOnFields({
    amount: Number(amount) > 0 ? '' : 'amount',
    receipt: number ? '' : 'receipt',
    receivedAt: received && new Date(received) <= new Date() ? '' : 'receivedAt',
    method: COUNTER_METHODS.includes(method) ? '' : 'paymentMethod',
  });
  if (Number(amount) !== booking.total) {
    throw new ApiError('AMOUNT_MISMATCH', 'The amount must equal the amount due.');
  }
  // A reversed receipt was a mistake, so its number can be entered again.
  if (bookings.some((item) => item.payment?.receipt === number && !item.payment.reversed)) {
    throw new ApiError('DUPLICATE_RECEIPT', 'This receipt number has already been used.');
  }
  return {
    amount: booking.total, receipt: number, receivedAt: received, by: user.name, byId: user.id, method,
  };
}

/** `override` is { called, reason }, for a change after departure. */
export async function cancelAgencyBooking(reference, { reason = '', override } = {}) {
  const { db, user, booking } = openBooking(reference);
  requireActive(booking);
  const forced = needsOverride(booking);
  if (forced && !isForced(override)) {
    throw new ApiError('NEEDS_OVERRIDE', 'Phone the passenger before making this change.');
  }
  const why = (forced ? override.reason : reason).trim();
  const wasPaid = booking.status === 'paid';
  failOnFields({ reason: wasPaid && !why ? 'reason' : '' });
  requireReason(user, why);
  note(db, user, booking, 'cancelled', { reason: why, called: forced, before: booking.status });
  cancelAndRefund(booking);
  save(db);
  return respond(staffBooking(booking));
}

export async function moveBooking(reference, {
  tripId, seats, override, reason = '',
}) {
  const {
    db, user, agencyId, booking,
  } = openBooking(reference);
  requireActive(booking);
  const target = agencyTrip(db, agencyId, tripId, booking.reference);
  const changesTrip = target.id !== booking.trip.id;
  const forced = changesTrip || needsOverride(booking);
  if (forced && !isForced(override)) {
    throw new ApiError('NEEDS_OVERRIDE', 'Phone the passenger before making this change.');
  }
  if (!changesTrip && booking.tripCancelled) {
    throw new ApiError('TRIP_CANCELLED', 'This trip is cancelled. Choose another one.');
  }
  const fits = booking.tripCancelled ? isReplacementTrip : isSimilarTrip;
  if (changesTrip && !fits(booking.trip, target)) {
    throw new ApiError('TRIP_MISMATCH', 'Choose a later trip with the same route and price.');
  }
  if (seats.length !== booking.seats.length || new Set(seats).size !== seats.length) {
    throw new ApiError('INVALID_SEATS', 'Choose the same number of seats.');
  }
  const free = new Set(target.seats.filter((seat) => seat.status === 'free').map(({ id }) => id));
  // Even a forced change can never give one seat to two passengers.
  const unavailable = seats.filter((id) => !free.has(id));
  if (unavailable.length) {
    throw new ApiError('SEATS_TAKEN', 'A chosen seat is not available.', { seats: unavailable });
  }
  const why = (forced ? override.reason : reason).trim();
  requireReason(user, why);
  note(db, user, booking, 'moved', {
    reason: why,
    called: forced,
    before: { departure: booking.trip.departure, seats: booking.seats },
    after: { departure: target.departure, seats },
  });
  placeBooking(booking, target, seats);
  save(db);
  return respond(staffBooking(booking));
}

export async function setBoarded(reference, boarded) {
  const { db, user, bookings } = open();
  const booking = findBooking(bookings, reference);
  if (booking.status !== 'paid') {
    throw new ApiError('NOT_PAID', 'Only paid passengers can board.');
  }
  if (booking.tripCancelled || booking.needsSeats) {
    throw new ApiError('CANNOT_BOARD', 'This passenger needs a new trip or seat first.');
  }
  booking.boarded = Boolean(boarded);
  booking.boardedAt = booking.boarded ? new Date().toISOString() : null;
  record(booking, user, booking.boarded ? 'boarded' : 'unboarded');
  save(db);
  return respond(staffBooking(booking));
}

/**
 * A reservation for a customer at the counter or on the phone. Their email is optional. A customer
 * who paid now gives a `method` and a receipt (for mobile money, the transaction number). A receipt
 * without a method was paid in cash.
 */
export async function createCounterBooking({
  tripId, seats, contact, receipt = '', method = '',
}) {
  const { db, user, bookings } = open();
  const email = normalizeEmail(contact.email);
  const number = receipt.trim().toUpperCase();
  const paidWith = method || (number ? 'cash' : '');
  failOnFields({
    name: nameError(contact.name),
    phone: phoneError(contact.phone),
    email: email ? emailError(email) : '',
    method: !paidWith || COUNTER_METHODS.includes(paidWith) ? '' : 'paymentMethod',
    receipt: paidWith && !number ? 'receipt' : '',
  });
  const trip = agencyTrip(db, user.agencyId, tripId);
  if (hasDeparted(trip) || trip.cancelled) {
    throw new ApiError('BOOKING_CLOSED', 'This trip has left or is cancelled.');
  }
  if (trip.agency.suspended) {
    throw new ApiError('AGENCY_SUSPENDED', 'Your agency cannot take new bookings.');
  }
  const free = new Set(trip.seats.filter((seat) => seat.status === 'free').map(({ id }) => id));
  if (!isPassengerCount(seats.length) || new Set(seats).size !== seats.length) {
    throw new ApiError('INVALID_SEATS', 'Choose from 1 to 9 seats.');
  }
  const unavailable = seats.filter((id) => !free.has(id));
  if (unavailable.length) {
    throw new ApiError('SEATS_TAKEN', 'A chosen seat is not available.', { seats: unavailable });
  }
  const now = new Date();
  const price = priceFor(trip.seatPrice, seats.length, trip.feeRate);
  const deadline = paymentDeadline(trip.departure, now);
  if (!number && new Date(deadline) <= now) {
    throw new ApiError('PAY_NOW', 'It is too close to departure to pay later.');
  }
  if (number && bookings.some((item) => item.payment?.receipt === number)) {
    throw new ApiError('DUPLICATE_RECEIPT', 'This receipt number has already been used.');
  }
  const booking = {
    reference: uniqueReference(db),
    userId: null,
    source: 'counter',
    createdById: user.id,
    trip: snapshot(trip),
    seats,
    contact: { name: contact.name.trim(), phone: contact.phone.trim(), email },
    ...price,
    status: number ? 'paid' : 'reserved',
    createdAt: now.toISOString(),
    paymentDeadline: deadline,
    paidAt: number ? now.toISOString() : null,
    payment: number
      ? {
        amount: price.total,
        receipt: number,
        receivedAt: now.toISOString(),
        by: user.name,
        byId: user.id,
        method: paidWith,
      }
      : null,
  };
  record(booking, user, 'created');
  db.bookings.push(booking);
  save(db);
  return respond(staffBooking(booking));
}

// ---- Ticket checks and daily sales ----
// The backend checks tickets in liveBooking.ts. In the demo the QR code holds the booking reference,
// and the results use the backend's names.

/** Today's departures, for the choice above the ticket check. */
export async function listBoardingTrips() {
  const trips = await listAgencyTrips(localDate());
  return trips.filter((trip) => !trip.cancelled).map(({ id, departure, from, to }) => ({
    id, departure, from, to,
  }));
}

/** What a ticket check shows. Contact details stay on the booking page. */
function checkedTicket(booking) {
  const { trip, payment } = booking;
  return {
    reference: booking.reference,
    status: booking.status,
    passenger: booking.contact.name,
    passengers: booking.passengers ?? [],
    trip: {
      id: trip.id,
      from: { name: trip.from.name },
      to: { name: trip.to.name },
      departure: trip.departure,
      agencyName: trip.agency.name,
      travelClass: trip.travelClass,
    },
    seats: booking.seats,
    paid: booking.status === 'paid',
    paymentMethod: payment?.method ?? booking.paymentMethod ?? null,
    total: booking.total,
    boarded: Boolean(booking.boarded),
    boardedAt: booking.boardedAt ?? null,
  };
}

/**
 * Checks a code in the backend's order. A ticket of another company is "not found", so other
 * companies' passengers stay private.
 */
function inspect(bookings, code, tripId, now = new Date()) {
  const wanted = String(code ?? '').trim().toUpperCase();
  if (wanted.length < 4 || wanted.length > 300) return { result: 'invalid_code', booking: null };
  const booking = bookings.find((item) => item.reference === wanted);
  if (!booking) return { result: 'not_found', booking: null };
  const reject = (result) => ({ result, booking });
  if (booking.boarded) return reject('used');
  if (booking.status === 'cancelled') return reject('cancelled');
  if (booking.status === 'expired') return reject('expired');
  if (booking.tripCancelled) return reject('trip_cancelled');
  if (booking.status !== 'paid' || booking.needsSeats) return reject('booking_not_valid');
  if (tripId && tripId !== booking.trip.id) return reject('wrong_trip');
  const { departure } = booking.trip;
  if (now > new Date(addHours(departure, LATE_BOARDING_HOURS))) return reject('too_late');
  if (now < new Date(addHours(departure, -BOARDING_OPENS_HOURS))) return reject('too_early');
  return reject('ok');
}

function checkResult({ result, booking }) {
  return {
    // Like the backend: a ticket checked too early is genuine, but cannot board yet.
    valid: result === 'ok' || result === 'too_early',
    canBoard: result === 'ok',
    result,
    opensAt: result === 'too_early'
      ? addHours(booking.trip.departure, -BOARDING_OPENS_HOURS) : null,
    ticket: booking ? checkedTicket(booking) : null,
  };
}

/** `tripId` is the departure being boarded. Without it, any of the company's trips. */
export async function verifyTicket(code, tripId = '') {
  const { bookings } = open(PERMISSIONS.TICKETS_VERIFY);
  return respond(checkResult(inspect(bookings, code, tripId)));
}

/**
 * Boards every passenger on the ticket. If the ticket can no longer board, nothing changes and the
 * answer says why, as a new check would.
 */
export async function boardTicket(code, tripId = '') {
  const { db, user, bookings } = open(PERMISSIONS.TICKETS_VERIFY);
  const found = inspect(bookings, code, tripId);
  if (found.result !== 'ok') return respond({ ...checkResult(found), boardedNow: false });
  const { booking } = found;
  booking.boarded = true;
  booking.boardedAt = new Date().toISOString();
  record(booking, user, 'boarded');
  save(db);
  return respond({ ...checkResult({ result: 'used', booking }), boardedNow: true });
}

/**
 * What the signed-in staff member sold on one day (Cameroon time): the bookings they made, and the
 * payments they took.
 */
export async function getAgentSales(date) {
  const { user, bookings } = open(PERMISSIONS.PAYMENTS_READ);
  failOnFields({ date: isValidDate(date) ? '' : 'date' });
  const onDay = (time) => Boolean(time) && localDate(time) === date;
  const made = bookings.filter((item) => item.createdById === user.id && onDay(item.createdAt));
  const transactions = bookings
    .filter(({ payment }) => payment && !payment.reversed && payment.byId === user.id
      && onDay(payment.receivedAt))
    .map(({
      reference, payment, contact, trip, seats,
    }) => ({
      reference,
      at: payment.receivedAt,
      passenger: contact.name,
      from: trip.from.name,
      to: trip.to.name,
      departure: trip.departure,
      seats: seats.length,
      amount: payment.amount,
      method: payment.method ?? 'cash',
      receipt: payment.receipt,
    }))
    .sort((a, b) => b.at.localeCompare(a.at));
  const sum = (list) => list.reduce((total, item) => total + item.amount, 0);
  const total = sum(transactions);
  const cash = sum(transactions.filter((item) => item.method === 'cash'));
  return respond({
    date,
    bookings: made.length,
    seats: made.reduce((count, item) => count + item.seats.length, 0),
    cash,
    digital: total - cash,
    total,
    transactions,
  });
}
