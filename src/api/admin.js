// TranspoHub's side of the mock API. Every function checks that an admin is signed in, and every
// change is logged with their name. A real server must enforce the same rules.
import { can, isAdminRole, isStaffRole } from '../constants/permissions.ts';
import { feeLedger } from '../domain/analytics.ts';
import { hasDeparted } from '../domain/booking.ts';
import {
  emailError, nameError, normalizeEmail,
} from '../domain/validation.ts';
import { checkPayment, record, seedAgency } from './agency.js';
import { agencies, agenciesIn, findTrip } from './catalog.js';
import { ApiError } from './error.ts';
import { issueToken } from './mock.js';
import {
  failOnFields, load, logAdmin, publicUser, randomId, requireTrip, requireUser, respond, save,
  snapshot, uniqueReference,
} from './store.js';

function open() {
  const db = load();
  const admin = requireUser(db);
  if (!isAdminRole(admin.role)) throw new ApiError('FORBIDDEN', 'Only admins can do this.');
  db.agencies ??= structuredClone(agenciesIn(db));
  db.adminLog ??= [];
  return { db, admin };
}

const log = ({ db, admin }, action, target) => logAdmin(db, admin, action, target);

function find(list, id) {
  const item = list.find((entry) => entry.id === id);
  if (!item) throw new ApiError('NOT_FOUND', 'There is no record like this.');
  return item;
}

// The ID is needed to change an account. Nothing secret is stored with it.
const adminUser = (user) => ({ id: user.id, ...publicUser(user), blocked: Boolean(user.blocked) });

export async function getAdminOverview() {
  const { db } = open();
  const count = (test) => db.users.filter((user) => test(user.role)).length;
  return respond({
    stats: {
      agencies: db.agencies.length,
      suspended: db.agencies.filter((item) => item.suspended).length,
      travelers: count((role) => role === 'passenger'),
      staff: count(isStaffRole),
    },
    log: db.adminLog.slice(0, 20),
  });
}

export async function listAdminAgencies() {
  const { db } = open();
  return respond(db.agencies.map((agency) => ({
    ...agency,
    staff: db.users.filter((user) => user.agencyId === agency.id).length,
  })));
}

function agencyFields(db, id, { name = '', paymentEn = '', paymentFr = '' }) {
  const wanted = name.trim();
  const taken = db.agencies.some((item) =>
    item.id !== id && item.name.toLowerCase() === wanted.toLowerCase());
  return {
    values: { name: wanted, paymentInstructions: { en: paymentEn.trim(), fr: paymentFr.trim() } },
    errors: {
      name: !wanted || taken ? 'agencyName' : '',
      paymentEn: paymentEn.trim() ? '' : 'required',
      paymentFr: paymentFr.trim() ? '' : 'required',
    },
  };
}

/** A new login has no password. Its owner chooses one from the link they are sent. */
function newLogin(db, { email, name }, role, agencyId = null) {
  const user = {
    id: randomId(), email: normalizeEmail(email), name: name.trim(), phone: '', verified: true, role, agencyId,
  };
  db.users.push(user);
  return { user: adminUser(user), previewToken: issueToken(db, user, 'reset') };
}

const loginErrors = (db, email, name) => ({
  email: emailError(email)
    || (db.users.some((user) => user.email === normalizeEmail(email)) ? 'emailUsed' : ''),
  staffName: nameError(name),
});

/** Add an agency that has been checked offline, with the login of its first staff member. */
export async function addAgency(form) {
  const context = open();
  const { db } = context;
  const { values, errors } = agencyFields(db, null, form);
  failOnFields({ ...errors, ...loginErrors(db, form.email, form.staffName) });
  const agency = { id: `a${randomId().slice(0, 8)}`, ...values, suspended: false };
  db.agencies.push(agency);
  const login = newLogin(db, { email: form.email, name: form.staffName }, 'operator', agency.id);
  log(context, 'agencyAdded', agency.name);
  save(db);
  return respond({ agency, previewToken: login.previewToken });
}

export async function updateAgency(id, form) {
  const context = open();
  const agency = find(context.db.agencies, id);
  const { values, errors } = agencyFields(context.db, id, form);
  failOnFields(errors);
  Object.assign(agency, values);
  log(context, 'agencyEdited', agency.name);
  save(context.db);
  return respond(agency);
}

/** Suspension stops new sales. The agency still serves passengers who have already booked. */
export async function setAgencySuspended(id, suspended, reason = '') {
  const context = open();
  const agency = find(context.db.agencies, id);
  failOnFields({ reason: suspended && !reason.trim() ? 'reason' : '' });
  agency.suspended = Boolean(suspended);
  log(context, suspended ? 'agencySuspended' : 'agencyRestored', `${agency.name} ${reason.trim()}`.trim());
  save(context.db);
  return respond(agency);
}

export async function listAdminUsers() {
  const { db, admin } = open();
  return respond({
    you: admin.id,
    users: db.users.map(adminUser),
    agencies: db.agencies.map(({ id, name }) => ({ id, name })),
  });
}

/**
 * Staff and admin logins. Passengers register themselves. Only a super admin adds admins, as in
 * the backend.
 */
export async function addLogin({
  email, staffName, role, agencyId,
}) {
  const context = open();
  const { db } = context;
  const forAgency = isStaffRole(role);
  const adminRole = isAdminRole(role) && can(context.admin, 'admins:manage');
  failOnFields({
    ...loginErrors(db, email, staffName),
    role: forAgency || adminRole ? '' : 'required',
    agencyId: !forAgency || db.agencies.some((item) => item.id === agencyId) ? '' : 'required',
  });
  const login = newLogin(db, { email, name: staffName }, role, forAgency ? agencyId : null);
  log(context, 'loginAdded', login.user.email);
  save(db);
  return respond(login);
}

/** A blocked account is signed out and cannot sign in again until unblocked. */
export async function setUserBlocked(id, blocked) {
  const context = open();
  const user = find(context.db.users, id);
  if (user.id === context.admin.id) {
    throw new ApiError('OWN_ACCOUNT', 'You cannot block your own account.');
  }
  user.blocked = Boolean(blocked);
  log(context, user.blocked ? 'userBlocked' : 'userUnblocked', user.email);
  save(context.db);
  return respond(adminUser(user));
}

// ---- Bookings, payments and refunds ----

export async function listAllBookings() {
  const { db } = open();
  seedAgency(db, agencies[0].id);
  save(db);
  return respond({
    bookings: db.bookings.map(({
      userId, idempotencyKey, requestHash, ...booking
    }) => booking),
    agencies: db.agencies.map(({ id, name }) => ({ id, name })),
  });
}

function openBooking(reference) {
  const context = open();
  const booking = context.db.bookings.find((item) => item.reference === reference);
  if (!booking) throw new ApiError('BOOKING_NOT_FOUND', 'No booking has this reference.');
  return { ...context, booking };
}

function note({ db, admin }, booking, action, reason) {
  record(booking, admin, action, { reason });
  logAdmin(db, admin, action, `${booking.reference} ${reason}`.trim());
  save(db);
}

/**
 * Undo a payment that should not have been recorded. The booking is cancelled. `received` says
 * the passenger did hand over money, which then has to be returned.
 */
export async function reversePayment(reference, { reason = '', received = false } = {}) {
  const context = openBooking(reference);
  const { booking, admin } = context;
  failOnFields({ reason: reason.trim() ? '' : 'reason' });
  if (booking.status !== 'paid') {
    throw new ApiError('INVALID_STATUS', 'Only a paid booking has a payment to reverse.');
  }
  // Payment records are kept, and marked as reversed.
  booking.payment = { ...booking.payment, reversed: true, reversedBy: admin.name };
  booking.status = 'cancelled';
  booking.paidAt = null;
  booking.boarded = false;
  booking.needsSeats = false;
  booking.refundDue = Boolean(received);
  note(context, booking, 'reversed', reason.trim());
  return respond(booking);
}

/** `receipt` is the proof that the passenger got their money back. */
export async function markRefunded(reference, { receipt = '' } = {}) {
  const context = openBooking(reference);
  const { booking } = context;
  failOnFields({ receipt: receipt.trim() ? '' : 'receipt' });
  if (!booking.refundDue) throw new ApiError('INVALID_STATUS', 'No refund is due.');
  booking.refundDue = false;
  booking.refundedAt = new Date().toISOString();
  note(context, booking, 'refunded', receipt.trim().toUpperCase());
  return respond(booking);
}

/**
 * Money that arrived after a booking expired. If the trip still has room, make a new paid booking.
 * Otherwise flag a refund. The expired booking is never reopened.
 */
export async function handleLatePayment(reference, form) {
  const context = openBooking(reference);
  const { db, admin, booking } = context;
  const reason = form.reason?.trim() ?? '';
  failOnFields({ reason: reason ? '' : 'reason' });
  if (booking.status !== 'expired' || booking.lateHandled) {
    throw new ApiError('INVALID_STATUS', 'This booking has no late payment to handle.');
  }
  const ofAgency = db.bookings.filter((item) => item.trip.agency.id === booking.trip.agency.id);
  const payment = checkPayment(booking, ofAgency, admin, form);

  const current = findTrip(booking.trip.id, db);
  const trip = current && !current.cancelled && !current.agency.suspended && !hasDeparted(current)
    ? requireTrip(db, current.id) : null;
  const free = trip?.seats.filter((seat) => seat.status === 'free').map(({ id }) => id) ?? [];
  booking.lateHandled = true;

  if (free.length < booking.seats.length) {
    booking.payment = payment;
    booking.refundDue = true;
    note(context, booking, 'lateRefund', reason);
    return respond(booking);
  }
  const now = new Date().toISOString();
  const kept = booking.seats.every((seat) => free.includes(seat));
  const replacement = {
    reference: uniqueReference(db),
    userId: booking.userId,
    source: booking.source ?? 'online',
    trip: snapshot(trip),
    seats: kept ? booking.seats : free.slice(0, booking.seats.length),
    contact: booking.contact,
    subtotal: booking.subtotal,
    fee: booking.fee,
    total: booking.total,
    status: 'paid',
    createdAt: now,
    paymentDeadline: now,
    paidAt: now,
    payment,
  };
  db.bookings.push(replacement);
  record(replacement, admin, 'lateRebooked', { reason: `${booking.reference} ${reason}` });
  note(context, booking, 'lateRebooked', `${replacement.reference} ${reason}`);
  return respond(booking);
}

// ---- Service fees ----

export async function getFees() {
  const { db } = open();
  seedAgency(db, agencies[0].id);
  save(db);
  return respond({
    rows: feeLedger(db.bookings, db.feeReceipts),
    agencies: db.agencies.map(({ id, name }) => ({ id, name })),
  });
}

/** `amount` is what the admin saw as outstanding, so a changed total is not accepted unseen. */
export async function markFeeReceived({
  agencyId, month, amount, receipt = '',
}) {
  const context = open();
  const { db, admin } = context;
  const number = receipt.trim().toUpperCase();
  failOnFields({
    receipt: !number || db.feeReceipts?.some((item) => item.receipt === number) ? 'feeReceipt' : '',
  });
  const row = feeLedger(db.bookings, db.feeReceipts)
    .find((item) => item.agencyId === agencyId && item.month === month);
  if (!row || row.outstanding <= 0 || row.outstanding !== amount) {
    throw new ApiError('FEE_CHANGED', 'The amount owed has changed. Reload the page.');
  }
  db.feeReceipts = [...(db.feeReceipts ?? []), {
    agencyId, month, amount, receipt: number, at: new Date().toISOString(), by: admin.name,
  }];
  log(context, 'feeReceived', `${find(db.agencies, agencyId).name} ${month} ${amount} ${number}`);
  save(db);
  return respond(null);
}
