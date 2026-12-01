// A browser-only stand-in for the API in docs/PRD.md, section 4.4.
// It is for reviewing the interface. It is not secure and never stores or checks passwords.
// To connect the backend, write an HTTP client with these functions and change src/api/index.js.
import {
  canTravelerCancel, holdsSeats, isOpenForBooking, isOverdue, paymentDeadline, priceFor,
} from '../domain/booking.js';
import { isPassengerCount, searchErrors } from '../domain/search.js';
import { addHours } from '../domain/time.js';
import {
  contactErrors, emailError, nameError, normalizeEmail, onlyErrors, passwordError, phoneError,
} from '../domain/validation.js';
import { findTrip, locations, routes, tripsFor } from './catalog.js';
import { ApiError } from './error.js';

// Version 2 saves codes instead of English text. Older preview data can't be translated.
const KEY = 'transpohub.preview.v2';
const OLD_KEY = 'transpohub.preview.v1';
const emptyDb = () => ({ users: [], tokens: [], bookings: [], sessionUserId: null });

const save = (db) => localStorage.setItem(KEY, JSON.stringify(db));

function load() {
  // Old data can include contact details, so do not leave it in the browser.
  localStorage.removeItem(OLD_KEY);
  let db;
  try {
    db = { ...emptyDb(), ...JSON.parse(localStorage.getItem(KEY)) };
  } catch {
    db = emptyDb();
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

const publicUser = ({ email, name, phone, verified }) => ({ email, name, phone, verified });

const publicBooking = ({ userId, idempotencyKey, requestHash, ...booking }) => booking;

const currentUser = (db) => db.users.find((user) => user.id === db.sessionUserId);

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

function withBookedSeats(db, trip) {
  const booked = new Set(db.bookings
    .filter((booking) => booking.trip.id === trip.id && holdsSeats(booking.status))
    .flatMap((booking) => booking.seats));
  return {
    ...trip,
    seats: trip.seats.map((seat) => (booked.has(seat.id) ? { ...seat, status: 'taken' } : seat)),
  };
}

function requireTrip(db, id) {
  const trip = findTrip(id);
  if (!trip) {
    throw new ApiError('TRIP_NOT_FOUND', 'This trip is not available. Search for another one.');
  }
  return withBookedSeats(db, trip);
}

function issueToken(db, user, purpose) {
  const token = randomId();
  const hours = purpose === 'verify' ? 24 : 0.5;
  db.tokens.push({
    token, purpose, userId: user.id, expiresAt: addHours(new Date(), hours), used: false,
  });
  return token;
}

function redeemToken(db, value, purpose) {
  const token = db.tokens.find((item) => item.token === value && item.purpose === purpose);
  if (!token || token.used || new Date(token.expiresAt) <= new Date()) {
    throw new ApiError('INVALID_LINK', 'This link has expired or has already been used.');
  }
  token.used = true;
  return db.users.find((user) => user.id === token.userId);
}

export async function listLocations() {
  return respond({ locations, routes });
}

export async function searchTrips(search) {
  failOnFields(searchErrors(search));
  const db = load();
  const trips = tripsFor(search.from, search.to, search.date)
    .filter((trip) => isOpenForBooking(trip.departure))
    .map((trip) => withBookedSeats(db, trip))
    .filter((trip) =>
      trip.seats.filter((seat) => seat.status === 'free').length >= search.passengers);
  return respond(trips);
}

export async function getTrip(id) {
  return respond(requireTrip(load(), id));
}

export async function me() {
  const user = currentUser(load());
  return respond(user ? publicUser(user) : null);
}

export async function updateMe({ name, phone }) {
  failOnFields({ name: nameError(name), phone: phoneError(phone) });
  const db = load();
  const user = requireUser(db);
  user.name = name.trim();
  user.phone = phone.trim();
  save(db);
  return respond(publicUser(user));
}

// New and existing emails get the same response, so this never reveals who has an account.
export async function register({ email, password }) {
  failOnFields({ email: emailError(email), password: passwordError(password) });
  const db = load();
  const normalized = normalizeEmail(email);
  let user = db.users.find((item) => item.email === normalized);
  if (!user) {
    user = { id: randomId(), email: normalized, name: '', phone: '', verified: false };
    db.users.push(user);
  }
  const previewToken = issueToken(db, user, 'verify');
  save(db);
  return respond({ previewToken });
}

export async function resendVerification({ email }) {
  failOnFields({ email: emailError(email) });
  const db = load();
  const user = db.users.find((item) => item.email === normalizeEmail(email));
  const previewToken = user && !user.verified ? issueToken(db, user, 'verify') : null;
  save(db);
  return respond({ previewToken });
}

export async function verifyEmail({ token }) {
  const db = load();
  const user = redeemToken(db, token, 'verify');
  user.verified = true;
  db.sessionUserId = user.id;
  save(db);
  return respond(publicUser(user));
}

export async function login({ email, password }) {
  failOnFields({ email: emailError(email), password: password ? '' : 'password' });
  const db = load();
  const user = db.users.find((item) => item.email === normalizeEmail(email));
  if (!user || passwordError(password)) {
    throw new ApiError(
      'BAD_CREDENTIALS',
      'That email and password do not match. Check both, or reset your password.',
    );
  }
  db.sessionUserId = user.id;
  save(db);
  return respond(publicUser(user));
}

export async function logout() {
  const db = load();
  db.sessionUserId = null;
  save(db);
  return respond(null);
}

export async function forgotPassword({ email }) {
  failOnFields({ email: emailError(email) });
  const db = load();
  const user = db.users.find((item) => item.email === normalizeEmail(email));
  const previewToken = user ? issueToken(db, user, 'reset') : null;
  save(db);
  return respond({ previewToken });
}

export async function resetPassword({ token, password }) {
  failOnFields({ password: passwordError(password) });
  const db = load();
  const user = redeemToken(db, token, 'reset');
  if (db.sessionUserId === user.id) db.sessionUserId = null;
  save(db);
  return respond(null);
}

export async function createBooking(request, idempotencyKey) {
  const { tripId, seats, contact, expectedTotal } = request;
  const db = load();
  const user = requireUser(db);
  if (!user.verified) {
    throw new ApiError('UNVERIFIED', 'Verify your email before you reserve.');
  }

  const requestHash = JSON.stringify(request);
  const earlier = db.bookings.find(
    (item) => item.userId === user.id && item.idempotencyKey === idempotencyKey,
  );
  if (earlier) {
    if (earlier.requestHash === requestHash) return respond(publicBooking(earlier));
    throw new ApiError('KEY_REUSED', 'This request changed while it was being sent. Try again.');
  }

  failOnFields(contactErrors(contact));
  const trip = requireTrip(db, tripId);
  if (!isOpenForBooking(trip.departure)) {
    throw new ApiError('BOOKING_CLOSED', 'Booking for this trip has closed. Choose a later trip.');
  }

  const known = new Set(trip.seats.map((seat) => seat.id));
  const validSeats = isPassengerCount(seats.length)
    && new Set(seats).size === seats.length
    && seats.every((seat) => known.has(seat));
  if (!validSeats) {
    throw new ApiError(
      'INVALID_SEATS',
      'This seat choice is not valid for this trip. Go back and choose again.',
    );
  }

  const unavailable = trip.seats
    .filter((seat) => seats.includes(seat.id) && seat.status !== 'free')
    .map((seat) => seat.id);
  if (unavailable.length) {
    throw new ApiError('SEATS_TAKEN', 'Part of your seat choice is no longer available.', {
      seats: unavailable,
    });
  }

  const price = priceFor(trip.seatPrice, seats.length, trip.feeRate);
  if (price.total !== expectedTotal) {
    throw new ApiError('PRICE_CHANGED', 'The price changed while you were checking out.', {
      seatPrice: trip.seatPrice, feeRate: trip.feeRate,
    });
  }

  let reference = newReference();
  while (db.bookings.some((item) => item.reference === reference)) reference = newReference();

  const { seats: tripSeats, ...tripDetails } = trip;
  const now = new Date();
  const booking = {
    reference,
    userId: user.id,
    idempotencyKey,
    requestHash,
    trip: tripDetails,
    seats,
    contact,
    ...price,
    status: 'reserved',
    createdAt: now.toISOString(),
    paymentDeadline: paymentDeadline(trip.departure, now),
    paidAt: null,
  };
  db.bookings.push(booking);
  save(db);
  return respond(publicBooking(booking));
}

export async function listBookings() {
  const db = load();
  const user = requireUser(db);
  return respond(db.bookings.filter((item) => item.userId === user.id).map(publicBooking));
}

export async function getBooking(reference) {
  return respond(publicBooking(ownBooking(load(), reference)));
}

export async function cancelBooking(reference) {
  const db = load();
  const booking = ownBooking(db, reference);
  if (!canTravelerCancel(booking)) {
    throw new ApiError(
      'INVALID_STATUS',
      'This booking can no longer be cancelled here. Reload the page to see its latest status.',
    );
  }
  booking.status = 'cancelled';
  save(db);
  return respond(publicBooking(booking));
}

/** Review tool only. In the real product, staff record payments. */
export async function previewMarkPaid(reference) {
  const db = load();
  const booking = ownBooking(db, reference);
  if (booking.status !== 'reserved') {
    throw new ApiError('INVALID_STATUS', 'Only an unpaid reservation can be marked as paid.');
  }
  booking.status = 'paid';
  booking.paidAt = new Date().toISOString();
  save(db);
  return respond(publicBooking(booking));
}
