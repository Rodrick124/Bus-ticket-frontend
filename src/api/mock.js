// A browser-only stand-in for the API in docs/PRD.md, section 4.4.
// It is for reviewing the interface. It is not secure and never stores or checks passwords.
// To connect the backend, write an HTTP client with these functions and change src/api/index.js.
import {
  canTravelerCancel, holdsSeats, isOpenForBooking, isReplacementTrip, isTicket, paymentDeadline,
  priceFor,
} from '../domain/booking.ts';
import { isPassengerCount, searchErrors } from '../domain/search.ts';
import { addDays, addHours, localDate } from '../domain/time.ts';
import {
  contactErrors, emailError, nameError, normalizeEmail, passwordError, phoneError,
} from '../domain/validation.ts';
import {
  agenciesIn, locations, operatorsOn, profileOf, routesFor, stationsIn, tripsFor,
} from './catalog.js';
import { ApiError } from './error.ts';
import {
  cancelAndRefund, currentUser, failOnFields, load, ownBooking, placeBooking, publicBooking, publicUser,
  randomId, requireTrip, requireUser, respond, save, uniqueReference, withBookedSeats,
} from './store.js';

export function issueToken(db, user, purpose) {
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

const tomorrow = () => addDays(localDate(), 1);

/** Cities, and every route with its lowest seat price and the operators that run it. */
export async function listLocations() {
  const db = load();
  const date = tomorrow();
  const routes = routesFor(db)
    .map((route) => ({ ...route, operators: operatorsOn(route, db, date).length }))
    .filter((route) => route.operators > 0);
  return respond({ locations, routes });
}

/** Stations, for finding a city by one of its stations. */
export async function listStations() {
  return respond(stationsIn(load()).map(({
    id, name, city, type,
  }) => ({
    id, name, city, type,
  })));
}

function operatorSummary(db, agency) {
  const { city, description } = profileOf(agency.id);
  const date = tomorrow();
  const served = routesFor(db).filter((route) => operatorsOn(route, db, date).includes(agency.id));
  return {
    id: agency.id,
    name: agency.name,
    description,
    city: locations.find((place) => place.id === city)?.name ?? null,
    logo: null,
    routes: served,
  };
}

/** Operators that can sell tickets now. */
export async function listOperators() {
  const db = load();
  return respond(agenciesIn(db)
    .filter((agency) => !agency.suspended)
    .map((agency) => {
      const { routes, ...summary } = operatorSummary(db, agency);
      return { ...summary, routeCount: routes.length };
    }));
}

export async function getOperator(id) {
  const db = load();
  const agency = agenciesIn(db).find((item) => item.id === id && !item.suspended);
  if (!agency) throw new ApiError('NOT_FOUND', 'There is no operator like this.');
  const { routes, ...summary } = operatorSummary(db, agency);
  return respond({
    ...summary,
    routeCount: routes.length,
    routes: routes.map((route) => ({
      ...route,
      fromName: locations.find((place) => place.id === route.from).name,
      toName: locations.find((place) => place.id === route.to).name,
    })),
  });
}

export async function searchTrips(search) {
  failOnFields(searchErrors(search));
  const db = load();
  const trips = tripsFor(search.from, search.to, search.date, db)
    .filter((trip) => !trip.cancelled && !trip.agency.suspended && isOpenForBooking(trip.departure))
    .map((trip) => withBookedSeats(db, trip))
    .filter((trip) =>
      trip.seats.filter((seat) => seat.status === 'free').length >= search.passengers);
  return respond(trips);
}

/** With `holdId`, the seats in the caller's own hold show as free to them. */
export async function getTrip(id, { holdId } = {}) {
  const trip = requireTrip(load(), id, undefined, holdId);
  if (trip.cancelled || trip.agency.suspended) {
    throw new ApiError('TRIP_NOT_FOUND', 'This trip is not available. Search for another one.');
  }
  return respond(trip);
}

export async function me() {
  const user = currentUser(load());
  return respond(user ? publicUser(user) : null);
}

const compactPhone = (phone) => (phone ?? '').replace(/[\s().-]/g, '');

/** Like the backend, a new email or phone needs the password, and must be verified again. */
export async function updateMe({
  name, phone, email, currentPassword,
}) {
  const db = load();
  const user = requireUser(db);
  const newEmail = normalizeEmail(email ?? user.email);
  const emailChanged = newEmail !== user.email;
  const phoneChanged = compactPhone(phone) !== compactPhone(user.phone);
  const taken = emailChanged && db.users.some((item) => item.email === newEmail);
  failOnFields({
    name: nameError(name),
    phone: phoneError(phone),
    email: emailError(newEmail) || (taken ? 'emailUsed' : ''),
    // Passwords are never saved here, so any well-formed one is accepted.
    currentPassword: (emailChanged || phoneChanged) && passwordError(currentPassword)
      ? 'currentPassword' : '',
  });
  user.name = name.trim();
  user.phone = phone.trim();
  if (phoneChanged) user.phoneVerified = false;
  if (emailChanged) {
    user.email = newEmail;
    user.verified = false;
  }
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
    user = {
      id: randomId(), email: normalized, name: '', phone: '', verified: false, role: 'passenger',
    };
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
  if (user.blocked || (user.role === 'agent' && user.agentStatus === 'inactive')) {
    throw new ApiError('ACCOUNT_BLOCKED', 'This account is blocked. Contact support.');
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

const publicApplication = ({
  name, status, submittedAt, rejectionReason = null,
}) => ({
  name, status, submittedAt, rejectionReason,
});

/** The demo keeps applications but has no review: they stay pending. */
export async function getMyApplication() {
  const db = load();
  const user = requireUser(db);
  const application = (db.applications ?? []).find((item) => item.userId === user.id);
  return respond(application ? publicApplication(application) : null);
}

export async function applyAsOperator(form) {
  const db = load();
  const user = requireUser(db);
  if (user.role !== 'passenger') throw new ApiError('FORBIDDEN', 'Only passengers can apply.');
  db.applications ??= [];
  if (db.applications.some((item) => item.userId === user.id)) {
    throw new ApiError('CONFLICT', 'You have already applied.');
  }
  const companyName = (form.companyName ?? '').trim();
  const taken = db.applications.some((item) => item.name.toLowerCase() === companyName.toLowerCase());
  failOnFields({
    companyName: companyName.length < 2 ? 'companyName' : taken ? 'agencyName' : '',
    email: emailError(form.email),
    phone: phoneError(form.phone),
    city: (form.city ?? '').trim().length < 2 ? 'city' : '',
  });
  const application = {
    userId: user.id,
    name: companyName,
    // What the admin reviews. The applicant can change it on the company page.
    description: (form.description ?? '').trim(),
    email: normalizeEmail(form.email),
    phone: form.phone.trim(),
    city: form.city.trim(),
    status: 'pending',
    submittedAt: new Date().toISOString(),
  };
  db.applications.push(application);
  save(db);
  return respond(publicApplication(application));
}

/**
 * INTEGRATION PLACEHOLDER: the staff and admin pages for trips, bookings and sales. While they show
 * demo data, staff signed in through the real backend also become the demo's signed-in user.
 * Remove with the demo.
 */
export function previewAdoptUser(user, previousEmail = user.email) {
  const db = load();
  // After a change of email, the demo's bookings must stay with the same person.
  let saved = db.users.find((item) => item.email === user.email)
    ?? db.users.find((item) => item.email === previousEmail);
  if (!saved) {
    saved = { id: randomId(), email: user.email };
    db.users.push(saved);
  }
  Object.assign(saved, user, { blocked: false });
  db.sessionUserId = saved.id;
  save(db);
}

/** Without names for each seat, everyone travels under the lead passenger's name. */
const passengersFor = (seats, contact, passengers) => seats.map((seat) => ({
  seat,
  name: (passengers?.find((item) => item.seat === seat)?.name ?? contact.name ?? '').trim(),
}));

export async function createBooking(request, idempotencyKey) {
  const {
    tripId, seats, contact, expectedTotal, holdId = null, paymentChoice = 'agency',
  } = request;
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
  const passengers = passengersFor(seats, contact, request.passengers);
  failOnFields(Object.fromEntries(passengers.map(({ seat, name }) =>
    [`passenger-${seat}`, nameError(name) ? 'passengerName' : ''])));
  if (!['online', 'agency'].includes(paymentChoice)) {
    failOnFields({ paymentChoice: 'paymentChoice' });
  }
  const trip = requireTrip(db, tripId, undefined, holdId);
  if (trip.cancelled || trip.agency.suspended || !isOpenForBooking(trip.departure)) {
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

  const reference = uniqueReference(db);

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
    passengers,
    paymentChoice,
    paymentMethod: null,
    ...price,
    status: 'reserved',
    createdAt: now.toISOString(),
    paymentDeadline: paymentDeadline(trip.departure, now),
    paidAt: null,
  };
  db.bookings.push(booking);
  // The seats are booked now, so the hold has done its job.
  db.holds = (db.holds ?? []).filter((hold) => hold.id !== holdId);
  save(db);
  return respond(publicBooking(booking));
}

export async function listBookings() {
  const db = load();
  const user = requireUser(db);
  return respond(db.bookings.filter((item) => item.userId === user.id).map(publicBooking));
}

export async function listTickets() {
  return (await listBookings()).filter(isTicket);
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
  booking.cancelledAt = new Date().toISOString();
  save(db);
  return respond(publicBooking(booking));
}


const REPLACEMENT_DAYS = 7;

function cancelledTripBooking(db, reference) {
  const booking = ownBooking(db, reference);
  if (!booking.tripCancelled || !holdsSeats(booking.status)) {
    throw new ApiError('INVALID_STATUS', 'This booking has no choice to make.');
  }
  return booking;
}

/** Later trips a traveler can take instead of a cancelled one. */
export async function listReplacementTrips(reference) {
  const db = load();
  const { trip: cancelled, seats } = cancelledTripBooking(db, reference);
  const today = localDate();
  const trips = Array.from({ length: REPLACEMENT_DAYS }, (_, day) => addDays(today, day))
    .flatMap((date) => tripsFor(cancelled.from.id, cancelled.to.id, date, db))
    .filter((trip) => isReplacementTrip(cancelled, trip) && isOpenForBooking(trip.departure))
    .map((trip) => withBookedSeats(db, trip))
    .filter((trip) => trip.seats.filter((seat) => seat.status === 'free').length >= seats.length);
  return respond(trips);
}

/** The traveler keeps the price already agreed, whatever the new trip costs. */
export async function chooseReplacement(reference, { tripId, seats }) {
  const db = load();
  const booking = cancelledTripBooking(db, reference);
  const trip = requireTrip(db, tripId);
  if (!isReplacementTrip(booking.trip, trip) || !isOpenForBooking(trip.departure)) {
    throw new ApiError('TRIP_MISMATCH', 'Choose a later trip with the same route.');
  }
  if (seats.length !== booking.seats.length || new Set(seats).size !== seats.length) {
    throw new ApiError('INVALID_SEATS', 'Choose the same number of seats.');
  }
  const free = new Set(trip.seats.filter((seat) => seat.status === 'free').map(({ id }) => id));
  const unavailable = seats.filter((id) => !free.has(id));
  if (unavailable.length) {
    throw new ApiError('SEATS_TAKEN', 'A chosen seat is not available.', { seats: unavailable });
  }
  placeBooking(booking, trip, seats);
  save(db);
  return respond(publicBooking(booking));
}

export async function refundCancelledTrip(reference) {
  const db = load();
  const booking = cancelledTripBooking(db, reference);
  cancelAndRefund(booking);
  save(db);
  return respond(publicBooking(booking));
}
