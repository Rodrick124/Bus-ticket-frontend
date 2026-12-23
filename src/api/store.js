// What the mock APIs share: the saved data and the checks on it.
import { holdsSeats, isOverdue, paymentDeadline } from '../domain/booking.ts';
import { onlyErrors } from '../domain/validation.ts';
import { findTrip } from './catalog.js';
import { devAccounts } from './devAccounts.js';
import { ApiError } from './error.ts';

// Version 2 saves codes instead of English text. Older preview data can't be translated.
const DB_KEY = 'transpohub.preview.v2';
const OLD_KEY = 'transpohub.preview.v1';
const emptyDb = () => ({ users: [], tokens: [], bookings: [], sessionUserId: null });

const save = (db) => localStorage.setItem(DB_KEY, JSON.stringify(db));

function load() {
  // Old data can include contact details, so do not leave it in the browser.
  localStorage.removeItem(OLD_KEY);
  let db;
  try {
    db = { ...emptyDb(), ...JSON.parse(localStorage.getItem(DB_KEY)) };
  } catch {
    db = emptyDb();
  }
  // Data saved before the backend's role names were used.
  const renamed = { traveler: 'passenger', agency: 'operator' };
  for (const user of db.users) user.role = renamed[user.role] ?? user.role ?? 'passenger';
  // Sample accounts keep the role they are listed with, unless an admin has changed it since.
  for (const account of devAccounts) {
    const saved = db.users.find((user) => user.email === account.email);
    if (!saved) db.users.push({ ...account });
    else if (!saved.roleChanged) saved.role = account.role;
  }
  const overdue = db.bookings.filter((booking) => isOverdue(booking));
  for (const booking of overdue) booking.status = 'expired';
  if (overdue.length) save(db);
  return db;
}

const respond = (value) =>
  new Promise((resolve) => { setTimeout(() => resolve(structuredClone(value)), 250); });

const randomId = () => crypto.randomUUID();

function newReference() {
  // No 0, 1, I, L or O, so a reference is easy to read aloud at a counter.
  const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `TH-${[...bytes].map((byte) => alphabet[byte % alphabet.length]).join('')}`;
}

// Accounts saved before roles existed are passengers.
const publicUser = ({
  email, name, phone, verified, role = 'passenger', agencyId = null, avatar = null,
  phoneVerified = false,
}) => ({
  email, name, phone, verified, role, agencyId, avatar, phoneVerified,
});

// Travelers never see staff names or reasons. `refund` tells them where their money is.
const publicBooking = ({
  userId, idempotencyKey, requestHash, history, payment, boarded, refundDue, source, lateHandled,
  holdId, ...booking
}) => ({
  ...booking,
  refund: refundDue ? 'due' : booking.refundedAt ? 'refunded' : null,
});

const currentUser = (db) =>
  db.users.find((user) => user.id === db.sessionUserId && !user.blocked);

function requireUser(db) {
  const user = currentUser(db);
  if (!user) throw new ApiError('UNAUTHENTICATED', 'Sign in to continue.');
  return user;
}

function ownBooking(db, reference) {
  const user = requireUser(db);
  const booking = db.bookings.find(
    (item) => item.reference === reference && item.userId === user.id,
  );
  if (!booking) {
    throw new ApiError('BOOKING_NOT_FOUND', 'No booking with this reference is linked to your account.');
  }
  return booking;
}

function failOnFields(fields) {
  const found = onlyErrors(fields);
  if (Object.keys(found).length) {
    throw new ApiError('VALIDATION', 'Check the highlighted fields.', { fields: found });
  }
}

/** Holds that have not run out. */
const activeHolds = (db, now = new Date()) =>
  (db.holds ?? []).filter((hold) => new Date(hold.expiresAt) > now);

/**
 * Booked seats become `taken`, and seats held by another passenger at checkout become `held`.
 * `ignore` is a booking whose seats count as free; `ownHold` is the caller's own hold.
 */
function withBookedSeats(db, trip, ignore, ownHold) {
  const booked = new Set(db.bookings
    .filter((booking) => booking.trip.id === trip.id && holdsSeats(booking.status)
      && booking.reference !== ignore)
    .flatMap((booking) => booking.seats));
  const held = new Set(activeHolds(db)
    .filter((hold) => hold.tripId === trip.id && hold.id !== ownHold)
    .flatMap((hold) => hold.seats));
  const statusOf = (seat) => {
    if (booked.has(seat.id)) return 'taken';
    if (held.has(seat.id) && seat.status === 'free') return 'held';
    return seat.status;
  };
  return {
    ...trip,
    seats: trip.seats.map((seat) => {
      const status = statusOf(seat);
      return status === seat.status ? seat : { ...seat, status };
    }),
  };
}

/** `ignore` is a booking reference whose seats should count as free, for moving that booking. */
function requireTrip(db, id, ignore, ownHold) {
  const trip = findTrip(id, db);
  if (!trip) {
    throw new ApiError('TRIP_NOT_FOUND', 'This trip is not available. Search for another one.');
  }
  return withBookedSeats(db, trip, ignore, ownHold);
}

const snapshot = ({ seats, ...trip }) => trip;

/** Put a booking on a trip and seats that have already been checked. */
function placeBooking(booking, trip, seats) {
  if (trip.id !== booking.trip.id && booking.tripCancelled) {
    booking.tripCancelled = false;
    // Time spent waiting for the passenger's choice must not make the booking expire.
    if (booking.status === 'reserved') booking.paymentDeadline = paymentDeadline(trip.departure);
  }
  booking.trip = snapshot(trip);
  booking.seats = seats;
  booking.boarded = false;
  booking.needsSeats = false;
}

/** Cancel a booking. Money already paid is flagged for a refund. */
function cancelAndRefund(booking) {
  booking.refundDue = booking.status === 'paid';
  booking.status = 'cancelled';
  booking.cancelledAt = new Date().toISOString();
  booking.boarded = false;
  booking.needsSeats = false;
}

/** Every admin change is logged with their name. */
function logAdmin(db, admin, action, target) {
  db.adminLog ??= [];
  db.adminLog.unshift({
    id: randomId(), at: new Date().toISOString(), by: admin.name, role: admin.role, action, target,
  });
}

function uniqueReference(db) {
  let reference = newReference();
  while (db.bookings.some((item) => item.reference === reference)) reference = newReference();
  return reference;
}

export {
  DB_KEY,
  save,
  load,
  respond,
  randomId,
  newReference,
  uniqueReference,
  publicUser,
  publicBooking,
  currentUser,
  ownBooking,
  requireUser,
  failOnFields,
  activeHolds,
  withBookedSeats,
  requireTrip,
  snapshot,
  placeBooking,
  cancelAndRefund,
  logAdmin,
};
