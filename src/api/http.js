// The traveler side of the real backend, described in API_DOCS.md. It returns the same shapes as
// mock.js, so pages do not depend on which one is in use.
import { config } from '../config.js';
import { isOpenForBooking } from '../domain/booking.js';
import { searchErrors } from '../domain/search.js';
import { addHours, isValidDate, toUtc } from '../domain/time.js';
import { onlyErrors } from '../domain/validation.js';
import { ApiError } from './error.js';

const TOKEN_KEY = 'transpohub.token';
// The server stops on an ID of the wrong shape, unless it has the fixes made with this client.
const isId = (id) => /^[a-f\d]{24}$/i.test(id);

async function request(path, { method = 'GET', body } = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const response = await fetch(config.apiUrl + path, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  // A wrong password is also 401, and does not end a session.
  if (response.status === 401 && path !== '/auth/login') {
    localStorage.removeItem(TOKEN_KEY);
    throw new ApiError('UNAUTHENTICATED', 'Sign in to continue.');
  }
  // With no `code`, pages treat this like a connection failure and offer to try again.
  throw Object.assign(new Error(data.message), { status: response.status, data });
}

const tripNotFound = () =>
  new ApiError('TRIP_NOT_FOUND', 'This trip is not available. Search for another one.');
const bookingNotFound = () =>
  new ApiError('BOOKING_NOT_FOUND', 'No booking with this reference is linked to your account.');

const isTime = (time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time ?? '');
const minutesOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const hasSchedule = (bus) => isValidDate(bus.date) && isTime(bus.departure) && isTime(bus.arrival);

/** From text such as "6h 30m", or else from the two clock times. */
function durationOf({ duration = '', departure, arrival }) {
  const hours = Number(/(\d+)\s*h/i.exec(duration)?.[1] ?? 0);
  const minutes = Number(/(\d+)\s*m/i.exec(duration)?.[1] ?? 0);
  if (hours || minutes) return hours * 60 + minutes;
  if (!isTime(departure) || !isTime(arrival)) return 0;
  return (minutesOf(arrival) - minutesOf(departure) + 1440) % 1440;
}

// The server labels seats S1, S2 and so on. Pages use the number.
const seatId = (label) => label.replace(/^S/, '');

const place = (name) => ({ id: name, name });

function toTrip(bus, seatMap) {
  const durationMinutes = durationOf(bus);
  // A booking can point to a bus without a usable date or time, and must still be shown.
  const departure = toUtc(
    isValidDate(bus.date) ? bus.date : bus.createdAt.slice(0, 10),
    isTime(bus.departure) ? bus.departure : '00:00',
  );
  return {
    id: bus._id,
    agency: {
      id: bus.agency,
      name: bus.agency,
      paymentInstructions: {
        en: `Pay at the ${bus.agency} counter in your departure city. Give them your booking reference.`,
        fr: `Payez au guichet ${bus.agency} de votre ville de départ. Donnez votre référence de réservation.`,
      },
    },
    from: place(bus.from),
    to: place(bus.to),
    departure,
    arrival: addHours(departure, durationMinutes / 60),
    durationMinutes,
    travelClass: bus.type,
    amenities: bus.amenities ?? [],
    photo: bus.image,
    layout: {
      id: 'numbered', driverSide: 2, doorSide: 2, rows: Math.ceil(bus.seats / 4), count: bus.seats,
    },
    seatPrice: bus.price,
    // The server's total is the price times the seats, with no service fee.
    feeRate: 0,
    ...(seatMap && {
      seats: seatMap.map(({ seatNumber, available }, index) => ({
        id: seatId(seatNumber),
        row: Math.floor(index / 4) + 1,
        // Two seats, the aisle, then two seats.
        track: [1, 2, 4, 5][index % 4],
        position: index % 4 === 0 || index % 4 === 3 ? 'window' : 'aisle',
        status: available ? 'free' : 'taken',
      })),
    }),
  };
}

async function tripWithSeats(bus) {
  const { seatMap } = await request(`/buses/${bus._id}/availability`);
  return toTrip(bus, seatMap);
}

export async function listLocations() {
  const buses = await request('/buses');
  const routes = new Map();
  for (const bus of buses) {
    const key = `${bus.from}\n${bus.to}`;
    if (!routes.has(key) || bus.price < routes.get(key).price) {
      routes.set(key, {
        from: bus.from, to: bus.to, durationMinutes: durationOf(bus), price: bus.price,
      });
    }
  }
  const names = [...new Set(buses.flatMap((bus) => [bus.from, bus.to]))];
  return {
    locations: names.sort((a, b) => a.localeCompare(b)).map(place),
    routes: [...routes.values()],
  };
}

export async function searchTrips(search) {
  const fields = onlyErrors(searchErrors(search));
  if (Object.keys(fields).length) {
    throw new ApiError('VALIDATION', 'Check the highlighted fields.', { fields });
  }
  const { from, to, date } = search;
  const buses = await request(`/buses?${new URLSearchParams({ from, to, date })}`);
  // The server matches parts of city names, so keep only exact ones.
  const open = buses.filter((bus) => bus.from === from && bus.to === to && hasSchedule(bus)
    && isOpenForBooking(toUtc(bus.date, bus.departure)));
  const trips = await Promise.all(open.map(tripWithSeats));
  return trips
    .filter((trip) => trip.seats.filter((seat) => seat.status === 'free').length >= search.passengers)
    .sort((a, b) => a.departure.localeCompare(b.departure));
}

async function findBus(id) {
  if (!isId(id)) throw tripNotFound();
  try {
    return await request(`/buses/${id}`);
  } catch (error) {
    throw error.status === 404 ? tripNotFound() : error;
  }
}

export async function getTrip(id) {
  return tripWithSeats(await findBus(id));
}

// The server has no email verification, and staff dashboards are not connected to it yet.
function toUser({ name, email }) {
  return {
    name, email, phone: '', verified: true, role: 'traveler', agencyId: null,
  };
}

export async function me() {
  if (!localStorage.getItem(TOKEN_KEY)) return null;
  try {
    return toUser(await request('/auth/profile'));
  } catch (error) {
    if (error.code === 'UNAUTHENTICATED') return null;
    throw error;
  }
}

async function startSession(path, body) {
  const { user, token } = await request(path, { method: 'POST', body });
  localStorage.setItem(TOKEN_KEY, token);
  return toUser(user);
}

export async function register({ name, email, password }) {
  try {
    return await startSession('/auth/register', { name: name.trim(), email: email.trim(), password });
  } catch (error) {
    if (error.message !== 'Email already registered') throw error;
    throw new ApiError('EMAIL_TAKEN', 'This email already has an account.');
  }
}

export async function login({ email, password }) {
  try {
    return await startSession('/auth/login', { email: email.trim(), password });
  } catch (error) {
    if (error.status !== 401) throw error;
    throw new ApiError('BAD_LOGIN', 'That email and password do not match.');
  }
}

export async function logout() {
  localStorage.removeItem(TOKEN_KEY);
}

function toBooking(raw) {
  const paid = raw.paymentStatus === 'Paid';
  let status = paid ? 'paid' : 'reserved';
  if (raw.status === 'Cancelled') status = 'cancelled';
  return {
    reference: raw.bookingId,
    trip: toTrip(raw.bus),
    seats: raw.seats.map(seatId),
    contact: raw.passenger,
    subtotal: raw.total,
    fee: 0,
    total: raw.total,
    status,
    createdAt: raw.createdAt,
    // Unpaid bookings never expire on the server.
    paymentDeadline: null,
    paidAt: paid ? raw.updatedAt : null,
  };
}

// A booking whose bus was deleted has nothing to show.
const myBookings = async () => (await request('/bookings/user')).filter((booking) => booking.bus);

async function findBooking(reference) {
  const booking = (await myBookings()).find((item) => item.bookingId === reference);
  if (!booking) throw bookingNotFound();
  return booking;
}

export async function listBookings() {
  return (await myBookings()).map(toBooking);
}

export async function getBooking(reference) {
  return toBooking(await findBooking(reference));
}

export async function createBooking({
  tripId, seats, contact, expectedTotal,
}) {
  if (!isId(tripId)) throw tripNotFound();
  const labels = seats.map((id) => `S${id}`);
  try {
    const made = await request('/bookings', {
      method: 'POST',
      body: {
        busId: tripId, seats: labels, passenger: contact, total: expectedTotal,
      },
    });
    return await getBooking(made.bookingId);
  } catch (error) {
    if (error.status === 404) throw tripNotFound();
    if (error.message === 'Total does not match the price') {
      const { price } = await findBus(tripId);
      throw new ApiError('PRICE_CHANGED', 'The price changed while you were checking out.', {
        seatPrice: price, feeRate: 0,
      });
    }
    if (error.status !== 409 && error.message !== 'Not enough seats available') throw error;
    // An earlier attempt may have worked even though its answer was lost.
    const mine = (await myBookings()).find((item) => item.bus._id === tripId
      && item.status !== 'Cancelled' && [...item.seats].sort().join() === [...labels].sort().join());
    if (mine) return toBooking(mine);
    throw new ApiError('SEATS_TAKEN', 'Part of your seat choice is no longer available.', {
      seats: (error.data.seats ?? labels).map(seatId),
    });
  }
}

export async function cancelBooking(reference) {
  const booking = await findBooking(reference);
  if (booking.status !== 'Pending' || booking.paymentStatus !== 'Unpaid') {
    throw new ApiError('INVALID_STATUS', 'This booking can no longer be cancelled here.');
  }
  await request(`/bookings/${booking._id}/cancel`, { method: 'PUT' });
  return getBooking(reference);
}
