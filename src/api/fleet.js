// Buses, drivers, schedules and single-trip changes. `open` checks that operator staff are signed
// in, and that their role may make the change.
import { PERMISSIONS } from '../constants/permissions.ts';
import { hasDeparted, holdsSeats, paymentDeadline } from '../domain/booking.ts';
import { tripsClash, weeklyClash } from '../domain/fleet.ts';
import {
  buildSeats, customLayout, layoutErrors, layouts,
} from '../domain/layouts.ts';
import { addDays, localDate } from '../domain/time.ts';
import { nameError, phoneError } from '../domain/validation.ts';
import { open, record } from './agency.js';
import { findTrip, locations, routesFor, tripsFor } from './catalog.js';
import { ApiError } from './error.ts';
import {
  failOnFields, randomId, respond, save, snapshot,
} from './store.js';

const isTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value ?? '');
const isPrice = (value) => Number.isInteger(Number(value)) && Number(value) > 0;
const newId = (prefix) => `${prefix}${randomId().slice(0, 8)}`;
const crew = (driverIds = []) => [...new Set(driverIds.filter(Boolean))];

function find(list, id) {
  const item = list.find((entry) => entry.id === id);
  if (!item) throw new ApiError('NOT_FOUND', 'Your agency has no record like this.');
  return item;
}

export async function getFleet() {
  const { fleet } = open();
  return respond({
    buses: fleet.buses,
    drivers: fleet.drivers,
    // Stopped schedules stay saved, so their past trips can still be opened.
    schedules: fleet.schedules.filter((item) => !item.until || item.until > localDate()),
    locations,
  });
}

function saveRecord(list, prefix, id, values) {
  if (id) return Object.assign(find(list, id), values);
  list.push({ id: newId(prefix), ...values });
  return list.at(-1);
}

/** A bus's class decides its seats, so it cannot change once the bus exists. */
export async function saveBus({
  id, plate = '', travelClass, amenities = [], active = true,
}) {
  const { db, fleet } = open(PERMISSIONS.BUSES_MANAGE);
  const number = plate.trim().toUpperCase();
  const known = id ? find(fleet.buses, id).travelClass : travelClass;
  failOnFields({
    plate: !number || fleet.buses.some((bus) => bus.plate === number && bus.id !== id) ? 'plate' : '',
    travelClass: ['classic', 'vip'].includes(known) ? '' : 'required',
  });
  const bus = saveRecord(fleet.buses, 'bus-', id, {
    plate: number, travelClass: known, amenities, active: Boolean(active),
  });
  save(db);
  return respond(bus);
}

/** Fails if an upcoming passenger on this bus has a seat that `layout` does not sell. */
function keepsBookedSeats(db, bookings, busId, layout) {
  const blocked = new Set(layout.blocked ?? []);
  const sellable = new Set(buildSeats(layout).map((seat) => seat.id).filter((seat) => !blocked.has(seat)));
  const affected = bookings.filter((booking) => holdsSeats(booking.status) && !booking.tripCancelled
    && !hasDeparted(booking.trip) && findTrip(booking.trip.id, db)?.busId === busId
    && booking.seats.some((seat) => !sellable.has(seat)));
  if (affected.length) {
    throw new ApiError('SEATS_IN_USE', 'Passengers have booked seats this plan takes away.', {
      references: affected.map((booking) => booking.reference),
    });
  }
}

/**
 * Give a bus its own seat plan. Like the backend, a plan cannot take away or put out of use a seat
 * that an upcoming passenger has booked: move those passengers first.
 */
export async function saveBusLayout(id, {
  rows, driverSide, doorSide, backBench, blocked = [],
}) {
  const { db, fleet, bookings } = open(PERMISSIONS.BUSES_MANAGE);
  const bus = find(fleet.buses, id);
  const numbers = { rows: Number(rows), driverSide: Number(driverSide), doorSide: Number(doorSide) };
  failOnFields(layoutErrors(numbers));
  const layout = customLayout({ ...numbers, backBench: Boolean(backBench), blocked });
  keepsBookedSeats(db, bookings, id, layout);
  bus.layout = layout;
  save(db);
  return respond(bus);
}

/** Back to the seats of the bus's class. */
export async function resetBusLayout(id) {
  const { db, fleet, bookings } = open(PERMISSIONS.BUSES_MANAGE);
  const bus = find(fleet.buses, id);
  keepsBookedSeats(db, bookings, id, layouts[bus.travelClass]);
  delete bus.layout;
  save(db);
  return respond(bus);
}

export async function saveDriver({
  id, name = '', phone = '', licence = '', active = true,
}) {
  const { db, fleet } = open(PERMISSIONS.BUSES_MANAGE);
  failOnFields({
    name: nameError(name),
    phone: phoneError(phone),
    licence: licence.trim() ? '' : 'required',
  });
  const driver = saveRecord(fleet.drivers, 'driver-', id, {
    name: name.trim(), phone: phone.trim(), licence: licence.trim(), active: Boolean(active),
  });
  save(db);
  return respond(driver);
}

/** A new assignment needs a bus and 1 or 2 drivers in service. `keep` may stay as they are. */
function requireInService(fleet, busId, driverIds, keep = {}) {
  const drivers = crew(driverIds);
  const usable = (list, id, kept) => list.some((item) => item.id === id && (item.active || kept));
  failOnFields({
    busId: usable(fleet.buses, busId, busId === keep.busId) ? '' : 'required',
    driverIds: drivers.length >= 1 && drivers.length <= 2
      && drivers.every((id) => usable(fleet.drivers, id, keep.driverIds?.includes(id)))
      ? '' : 'required',
  });
}

function requireFreeCrew(others, { busId, driverIds }) {
  if (others.some((other) => other.busId === busId)) {
    throw new ApiError('BUS_BUSY', 'This bus is already on another trip then.');
  }
  if (others.some((other) => other.driverIds.some((id) => driverIds.includes(id)))) {
    throw new ApiError('DRIVER_BUSY', 'A driver is already on another trip then.');
  }
}

// shortcut: a new schedule is not checked against buses swapped onto single trips; a server
// holding every dated trip should check those too.
const requireFreeSchedule = (fleet, schedule) => requireFreeCrew(
  fleet.schedules.filter((other) => other.id !== schedule.id && weeklyClash(schedule, other)),
  schedule,
);

export async function addSchedule({
  from, to, time, days = [], durationMinutes, price, busId, driverIds,
}) {
  const { db, fleet } = open(PERMISSIONS.SCHEDULES_MANAGE);
  const known = (id) => locations.some((place) => place.id === id);
  const minutes = Number(durationMinutes);
  failOnFields({
    from: known(from) ? '' : 'from',
    to: !known(to) ? 'to' : from === to ? 'sameCity' : '',
    time: isTime(time) ? '' : 'time',
    days: days.length ? '' : 'days',
    durationMinutes: Number.isInteger(minutes) && minutes > 0 && minutes < 24 * 60 ? '' : 'duration',
    price: isPrice(price) ? '' : 'price',
  });
  requireInService(fleet, busId, driverIds);
  const schedule = {
    id: newId('s'),
    from,
    to,
    time,
    days: [...new Set(days.map(Number))].sort(),
    durationMinutes: minutes,
    price: Number(price),
    busId,
    driverIds: crew(driverIds),
    // Tomorrow, so a new schedule never creates a trip that has already left.
    since: addDays(localDate(), 1),
    until: '',
  };
  requireFreeSchedule(fleet, schedule);
  fleet.schedules.push(schedule);
  save(db);
  return respond(schedule);
}

/** Price and drivers can change. For a new time or bus, stop the schedule and add another. */
export async function updateSchedule(id, { price, driverIds }) {
  const { db, fleet } = open(PERMISSIONS.SCHEDULES_MANAGE);
  const schedule = find(fleet.schedules, id);
  failOnFields({ price: isPrice(price) ? '' : 'price' });
  const next = { ...schedule, price: Number(price), driverIds: crew(driverIds) };
  requireInService(fleet, schedule.busId, next.driverIds, schedule);
  requireFreeSchedule(fleet, next);
  Object.assign(schedule, next);
  save(db);
  return respond(schedule);
}

/** Booked trips still run, so a schedule stops after its last booked date. */
export async function stopSchedule(id) {
  const { db, fleet, bookings } = open(PERMISSIONS.SCHEDULES_MANAGE);
  const schedule = find(fleet.schedules, id);
  const booked = bookings
    .filter((item) => holdsSeats(item.status) && !item.tripCancelled
      && findTrip(item.trip.id, db)?.scheduleId === id)
    .map((item) => addDays(localDate(item.trip.departure), 1));
  schedule.until = [addDays(localDate(), 1), ...booked].sort().at(-1);
  save(db);
  return respond(schedule);
}

function upcomingTrip(db, user, id) {
  const trip = findTrip(id, db);
  if (!trip || trip.agency.id !== user.agencyId) {
    throw new ApiError('TRIP_NOT_FOUND', 'Your agency has no trip like this.');
  }
  if (hasDeparted(trip) || trip.cancelled) {
    throw new ApiError('BOOKING_CLOSED', 'This trip has left or is cancelled.');
  }
  return trip;
}

const onTrip = (bookings, id) =>
  bookings.filter((item) => item.trip.id === id && holdsSeats(item.status) && !item.tripCancelled);

/**
 * Change the time, bus or drivers of one dated trip. Passengers whose seats the new bus does not
 * have are marked for staff to give them new ones.
 */
export async function changeTrip(id, { time, busId, driverIds }) {
  const {
    db, user, fleet, bookings,
  } = open(PERMISSIONS.TRIPS_MANAGE);
  const before = upcomingTrip(db, user, id);
  failOnFields({ time: isTime(time) ? '' : 'time' });
  requireInService(fleet, busId, driverIds, before);
  // Nothing is saved unless every check below passes.
  fleet.changes[id] = {
    ...fleet.changes[id], time, busId, driverIds: crew(driverIds),
  };
  const after = findTrip(id, db);
  if (hasDeparted(after)) throw new ApiError('BOOKING_CLOSED', 'That time has passed.');

  const date = localDate(after.departure);
  const others = [-1, 0, 1]
    .flatMap((offset) => routesFor(db)
      .flatMap((route) => tripsFor(route.from, route.to, addDays(date, offset), db)))
    .filter((trip) => trip.agency.id === user.agencyId && trip.id !== id && !trip.cancelled
      && tripsClash(after, trip));
  requireFreeCrew(others, after);

  const passengers = onTrip(bookings, id);
  const needed = passengers.reduce((sum, item) => sum + item.seats.length, 0);
  if (needed > after.seats.filter((seat) => seat.status === 'free').length) {
    throw new ApiError('BUS_TOO_SMALL', 'The new bus has too few seats.');
  }
  const offered = new Set(after.seats
    .filter((seat) => seat.status !== 'agency' && seat.status !== 'unavailable').map((s) => s.id));
  for (const booking of passengers) {
    booking.trip = snapshot(after);
    if (booking.seats.some((seat) => !offered.has(seat))) booking.needsSeats = true;
    if (booking.status === 'reserved') {
      // An earlier departure can only bring the payment deadline forward.
      const latest = paymentDeadline(after.departure);
      if (latest < booking.paymentDeadline) booking.paymentDeadline = latest;
    }
    record(booking, user, 'tripChanged');
  }
  save(db);
  return respond(snapshot(after));
}

/** Passengers then choose another trip or a refund, online or by phone with staff. */
export async function cancelTrip(id, { reason = '' } = {}) {
  const {
    db, user, fleet, bookings,
  } = open(PERMISSIONS.TRIPS_MANAGE);
  upcomingTrip(db, user, id);
  failOnFields({ reason: reason.trim() ? '' : 'reason' });
  fleet.changes[id] = { ...fleet.changes[id], cancelled: true };
  for (const booking of onTrip(bookings, id)) {
    booking.tripCancelled = true;
    booking.needsSeats = false;
    booking.boarded = false;
    record(booking, user, 'tripCancelled', { reason: reason.trim() });
  }
  save(db);
  return respond(snapshot(findTrip(id, db)));
}
