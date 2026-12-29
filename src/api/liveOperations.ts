// Buses, routes, schedules and trips, served by the backend. Operators work on their own company's.
// Administrators give the company as `company`.
import { routeEnd, routeEndValue } from '../domain/routes.ts';
import { planFromGrid, planToGrid, startingPlan } from '../domain/seatPlans.ts';
import { analyticsApi } from '../services/analytics.api.ts';
import { busesApi } from '../services/buses.api.ts';
import { routesApi } from '../services/routes.api.ts';
import { schedulesApi } from '../services/schedules.api.ts';
import { stationsApi } from '../services/stations.api.ts';
import { tripsApi } from '../services/trips.api.ts';
import type {
  BusView, ManagedTripView, RouteView, ScheduleView, SegmentFareView, StopInput, TripStatusInput,
} from '../types/api.ts';
import type { LocalDate } from '../types/domain.ts';
import {
  SEAT_CLASSES, type BusForm, type BusStatus, type FareForm, type Fares, type FleetBus,
  type OperatorRoute, type OperatorSchedule, type PartFare, type PartFareForm, type RouteForm, type ScheduleForm, type SeatPlan,
  type StaffTrip, type StationChoice, type TripForm, type TripsMade,
} from '../types/operations.ts';
import { ApiError } from './error.ts';
import {
  amenityName, everyPage, forCompany, ofCompany, renamingFields, serverAmenity, type FieldRule,
} from './liveHelpers.ts';
import { currentViewer } from './liveViewer.ts';

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
const numberOrNull = (value: string) => (value.trim() ? Number(value) : null);

// ---- Buses ----

const toBus = (view: BusView): FleetBus => ({
  id: view.id,
  name: view.name,
  plate: view.registrationNumber,
  type: view.type,
  manufacturer: view.manufacturer ?? '',
  model: view.model ?? '',
  amenities: view.amenities.map(amenityName),
  photos: view.images.map(({ id, url }) => ({ id, url })),
  status: view.status,
  statusReason: view.statusReason ?? '',
  seats: view.totalSeats,
  sellable: view.bookableSeats,
  classes: SEAT_CLASSES.filter((seatClass) => view.bookableByClass[seatClass]),
});

const busFields: Record<string, FieldRule> = {
  name: ['name', 'busName'],
  registrationNumber: ['plate', 'plate'],
  manufacturer: ['manufacturer', 'tooLong'],
  model: ['model', 'tooLong'],
};

export async function listFleet(company = ''): Promise<FleetBus[]> {
  return (await everyPage((query) => busesApi.list({ ...query, ...ofCompany(company) }))).map(toBus).sort(byName);
}

/**
 * A new bus starts with the standard plan that was chosen, or the usual one for its class. The
 * editor can change it.
 */
export async function saveBus(form: BusForm, id = '', company = ''): Promise<FleetBus> {
  const text = (value: string) => value.trim() || (id ? null : undefined);
  const input = {
    name: form.name.trim(),
    registrationNumber: form.plate.trim().toUpperCase(),
    type: form.type,
    manufacturer: text(form.manufacturer),
    model: text(form.model),
    amenities: form.amenities.map(serverAmenity),
  };
  if (id) return toBus(await renamingFields(busesApi.update(id, input), busFields));
  const added = { ...input, ...forCompany(company) };
  if (form.seatModel) {
    return toBus(await renamingFields(
      busesApi.create({ ...added, seatModel: form.seatModel }), busFields,
    ));
  }
  const {
    capacity, rows, columns, ...seatLayout
  } = planToGrid(startingPlan(form.type));
  return toBus(await renamingFields(busesApi.create({
    ...added, capacity, rows, columns, seatLayout,
  }), busFields));
}

/** `plan` is null when the seats were laid out in a way the editor can't draw. */
export async function getBusPlan(id: string): Promise<{ plan: SeatPlan | null }> {
  const { seatLayout } = await busesApi.get(id);
  return { plan: seatLayout ? planFromGrid(seatLayout) : null };
}

export async function saveBusPlan(id: string, plan: SeatPlan): Promise<FleetBus> {
  return toBus(await busesApi.setSeatLayout(id, planToGrid(plan)));
}

export async function setBusStatus(id: string, status: BusStatus, reason = '') {
  return toBus(await busesApi.setStatus(id, status, reason.trim() || undefined));
}

export async function archiveBus(id: string) {
  await busesApi.archive(id);
  return null;
}

export async function uploadBusPhoto(id: string, photo: Blob) {
  return toBus(await busesApi.addImage(id, photo));
}

export async function removeBusPhoto(id: string, photoId: string) {
  return toBus(await busesApi.removeImage(id, photoId));
}

// ---- Routes ----

const toEnd = ({ city, station }: RouteView['origin']) => ({
  stationId: station?.id ?? null, name: station?.name ?? city, city,
});

const toRoute = (view: RouteView): OperatorRoute => ({
  id: view.id,
  name: view.name,
  origin: toEnd(view.origin),
  destination: toEnd(view.destination),
  stops: [...view.stops].sort((a, b) => a.order - b.order).map((stop) => ({
    id: stop.id,
    stationId: stop.station?.id ?? '',
    name: stop.station?.name ?? stop.city,
    city: stop.city,
    km: stop.distanceFromOriginKm,
    minutes: stop.minutesFromOrigin,
    boarding: stop.allowBoarding,
    dropping: stop.allowDropping,
  })),
  distanceKm: view.distanceKm,
  durationMinutes: view.estimatedDurationMinutes,
  status: view.status,
});

export async function listRoutes(company = ''): Promise<OperatorRoute[]> {
  return (await everyPage((query) => routesApi.listManaged({ ...query, ...ofCompany(company) }))).map(toRoute).sort(byName);
}

/** The company's open stations, and those every company shares. */
export async function listRouteStations(company = ''): Promise<StationChoice[]> {
  const [own, all] = await Promise.all([
    everyPage((query) => stationsApi.listManaged({ ...query, ...ofCompany(company) })),
    everyPage((query) => stationsApi.listPublic(query)),
  ]);
  return [
    ...own.filter((station) => station.status !== 'inactive'),
    ...all.filter((station) => !station.operatorId),
  ]
    .map(({ id, name, city }) => ({ id, name, city }))
    .sort((a, b) => a.city.localeCompare(b.city) || byName(a, b));
}

const stopsOf = (form: RouteForm): StopInput[] => form.stops.map((stop) => {
  const km = numberOrNull(stop.km);
  const minutes = numberOrNull(stop.minutes);
  return {
    ...(stop.id && { id: stop.id }),
    stationId: stop.stationId,
    ...(km !== null && { distanceFromOriginKm: km }),
    ...(minutes !== null && { minutesFromOrigin: minutes }),
    allowBoarding: stop.boarding,
    allowDropping: stop.dropping,
  };
});

/** Errors about a stop look like `stops[0].stationId` or `stops.0.stationId`. */
async function renamingRoute<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof ApiError) {
      const names: Record<string, string> = {
        stationId: 'stationId', distanceFromOriginKm: 'km', minutesFromOrigin: 'minutes',
      };
      const codes: Record<string, string> = {
        stationId: 'station', km: 'stopOrder', minutes: 'stopOrder',
      };
      const fields: Record<string, string> = {};
      for (const [name, code] of Object.entries(error.fields)) {
        const [, index, part = ''] = /^stops[.[](\d+)\]?\.(\w+)/.exec(name) ?? [];
        const field = names[part];
        const end = /^(origin|destination)/.exec(name)?.[1];
        if (index && field) fields[`stops.${index}.${field}`] ??= codes[field]!;
        else if (end) fields[end] ??= name === 'destination' ? 'sameCity' : 'station';
        else if (name === 'estimatedDurationMinutes') fields.durationMinutes ??= 'journeyMinutes';
        else if (name === 'distanceKm') fields.distanceKm ??= 'distance';
        else fields[name] ??= name === 'name' ? 'routeName' : code;
      }
      error.fields = fields;
    }
    throw error;
  }
}

/**
 * The backend checks the stops against the distance and time it has, and takes them apart from the
 * rest. So a route that changes both first gets the larger numbers, then its stops, and then what
 * was entered.
 */
async function changeRoute(form: RouteForm, id: string) {
  const current = toRoute(await routesApi.get(id));
  const input = {
    origin: routeEnd(form.origin),
    destination: routeEnd(form.destination),
    distanceKm: Number(form.distanceKm),
    estimatedDurationMinutes: Number(form.durationMinutes),
  };
  const stops = stopsOf(form);
  const before = stopsOf({
    ...form,
    stops: current.stops.map((stop) => ({
      ...stop, km: String(stop.km ?? ''), minutes: String(stop.minutes ?? ''),
    })),
  });
  if (JSON.stringify(stops) !== JSON.stringify(before)) {
    const widest = {
      distanceKm: Math.max(current.distanceKm, input.distanceKm),
      estimatedDurationMinutes: Math.max(current.durationMinutes, input.estimatedDurationMinutes),
    };
    const isWider = widest.distanceKm !== current.distanceKm
      || widest.estimatedDurationMinutes !== current.durationMinutes;
    if (isWider) await routesApi.update(id, widest);
    try {
      await routesApi.replaceStops(id, stops);
    } catch (error) {
      if (isWider) {
        await routesApi.update(id, {
          distanceKm: current.distanceKm, estimatedDurationMinutes: current.durationMinutes,
        }).catch(() => {});
      }
      throw error;
    }
  }
  const name = form.name.trim();
  return routesApi.update(id, {
    ...(name !== current.name && { name: name || null }),
    ...(form.origin !== routeEndValue(current.origin) && { origin: input.origin }),
    ...(form.destination !== routeEndValue(current.destination) && { destination: input.destination }),
    distanceKm: input.distanceKm,
    estimatedDurationMinutes: input.estimatedDurationMinutes,
  });
}

export async function saveRoute(form: RouteForm, id = '', company = ''): Promise<OperatorRoute> {
  const name = form.name.trim();
  const saved = id ? changeRoute(form, id) : routesApi.create({
    ...forCompany(company),
    ...(name && { name }),
    origin: routeEnd(form.origin),
    destination: routeEnd(form.destination),
    distanceKm: Number(form.distanceKm),
    estimatedDurationMinutes: Number(form.durationMinutes),
    stops: stopsOf(form),
  });
  return toRoute(await renamingRoute(saved));
}

export async function setRouteStatus(id: string, status: 'active' | 'inactive') {
  return toRoute(await routesApi.setStatus(id, status));
}

export async function archiveRoute(id: string) {
  await routesApi.archive(id);
  return null;
}

// ---- Schedules ----

/** The backend can send null for classes without a price. */
export const partsOf = (list: SegmentFareView[] = []): PartFare[] =>
  list.map(({ fromCity, toCity, fares }) => ({
    from: fromCity,
    to: toCity,
    fares: Object.fromEntries(Object.entries(fares).filter(([, amount]) => amount)) as Fares,
  }));

const toSchedule = (view: ScheduleView): OperatorSchedule => ({
  id: view.id,
  name: view.name ?? view.route?.name ?? '',
  route: { id: view.route?.id ?? '', name: view.route?.name ?? '' },
  bus: {
    id: view.bus?.id ?? '', name: view.bus?.name ?? '', plate: view.bus?.registrationNumber ?? '',
  },
  time: view.departureTime,
  durationMinutes: view.durationMinutes,
  days: view.recurrence.type === 'weekly' ? view.recurrence.daysOfWeek : [],
  dates: view.recurrence.type === 'dates' ? view.recurrence.dates : [],
  from: view.validFrom,
  until: view.validUntil,
  fares: view.fares,
  parts: partsOf(view.segmentFares),
  opensDays: view.bookingOpensDaysBefore,
  closesMinutes: view.bookingClosesMinutesBefore,
  status: view.status,
  tripsUntil: view.generatedUntil,
});

const fareFields: Record<string, FieldRule> = Object.fromEntries(
  SEAT_CLASSES.map((seatClass) => [`fares.${seatClass}`, [`fares.${seatClass}`, 'fare']]),
);

const scheduleFields: Record<string, FieldRule> = {
  ...fareFields,
  busId: ['busId', 'busInService'],
  routeId: ['routeId', 'routeInUse'],
  departureTime: ['time', 'time'],
  durationMinutes: ['durationMinutes', 'journeyMinutes'],
  'recurrence.dates': ['dates', 'dates'],
  validFrom: ['from', 'date'],
  validUntil: ['until', 'endDate'],
  bookingOpensDaysBefore: ['opensDays', 'bookingWindow'],
  bookingClosesMinutesBefore: ['closesMinutes', 'bookingWindow'],
};

/** Prices for the classes the bus has. */
export const faresOf = (form: FareForm): Fares => Object.fromEntries(
  SEAT_CLASSES.filter((seatClass) => form[seatClass].trim())
    .map((seatClass) => [seatClass, Number(form[seatClass])]),
);

export async function listSchedules(company = ''): Promise<OperatorSchedule[]> {
  return (await everyPage((query) => schedulesApi.list({ ...query, ...ofCompany(company) }))).map(toSchedule)
    .sort((a, b) => a.route.name.localeCompare(b.route.name) || a.time.localeCompare(b.time));
}

const segmentFaresOf = (parts: PartFareForm[]): SegmentFareView[] =>
  parts.map(({ from, to, fares }) => ({ fromCity: from, toCity: to, fares: faresOf(fares) }));

/** Errors about a part look like `segmentFares[0]` or `segmentFares.0.fares`. */
async function renamingParts<T>(work: Promise<T>, rules: Record<string, FieldRule>): Promise<T> {
  try {
    return await renamingFields(work, rules);
  } catch (error) {
    if (error instanceof ApiError) {
      error.fields = Object.fromEntries(Object.entries(error.fields).map(([name, code]) => {
        const index = /^segmentFares[.[](\d+)/.exec(name)?.[1];
        return index ? [`parts.${index}.route`, 'part'] : [name, code];
      }));
    }
    throw error;
  }
}

/** Changes apply to trips made afterwards. */
export async function saveSchedule(
  form: ScheduleForm, id = '', company = '',
): Promise<OperatorSchedule> {
  const input = {
    busId: form.busId,
    departureTime: form.time,
    durationMinutes: numberOrNull(form.durationMinutes),
    ...(form.runs === 'weekly' ? {
      recurrence: { type: 'weekly' as const, daysOfWeek: form.days },
      validFrom: form.from,
      validUntil: form.until || null,
    } : { recurrence: { type: 'dates' as const, dates: form.dates } }),
    fares: faresOf(form.fares),
    segmentFares: segmentFaresOf(form.parts),
    bookingOpensDaysBefore: Number(form.opensDays),
    bookingClosesMinutesBefore: Number(form.closesMinutes),
  };
  return toSchedule(await renamingParts(id
    ? schedulesApi.update(id, input)
    : schedulesApi.create({ ...input, routeId: form.routeId, ...forCompany(company) }), scheduleFields));
}

export async function setScheduleStatus(id: string, status: 'active' | 'inactive') {
  return toSchedule(await schedulesApi.setStatus(id, status));
}

export async function archiveSchedule(id: string) {
  await schedulesApi.archive(id);
  return null;
}

/** Makes the trips up to a day. Days that have theirs already are left alone. */
export async function makeTrips(id: string, until: LocalDate): Promise<TripsMade> {
  const made = await renamingFields(schedulesApi.generateTrips(id, until), {
    to: ['until', 'tripsUntil'],
  });
  return { created: made.created.length, conflicts: made.conflicts };
}

// ---- Trips ----

export const toStaffTrip = (view: ManagedTripView): StaffTrip => ({
  id: view.id,
  companyId: view.operatorId,
  name: view.routeName,
  departure: view.departureAt,
  expected: view.expectedDepartureAt,
  status: view.status,
  delayMinutes: view.delayMinutes,
  reason: view.statusReason,
  busName: view.bus.name,
  plate: view.bus.registrationNumber,
  booked: view.bookedSeats,
  sellable: view.bookableSeats,
});

const minutesBetween = (from: string, to: string) =>
  Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60_000);

/**
 * Every departure of one day. Agents get those from their own station, at its times, and
 * administrators those of every company unless they give one.
 */
export async function listDepartures(date: LocalDate, company = ''): Promise<StaffTrip[]> {
  if (currentViewer()?.role === 'agent') {
    const { trips } = await analyticsApi.agentDashboard(date);
    return trips.map((trip) => ({
      id: trip.id,
      name: trip.routeName,
      departure: trip.scheduledAt,
      expected: trip.expectedAt,
      status: trip.status,
      delayMinutes: minutesBetween(trip.scheduledAt, trip.expectedAt),
      reason: null,
      busName: trip.bus.name,
      plate: trip.bus.registrationNumber,
      booked: trip.bookedSeats,
      sellable: trip.bookableSeats,
    }));
  }
  return (await everyPage((query) => tripsApi.listManaged({
    ...query, date, ...ofCompany(company),
  }))).map(toStaffTrip);
}

/** A departure outside the schedules. Gives the new trip's ID. */
export async function addTrip(form: TripForm, company = ''): Promise<string> {
  const { id } = await renamingFields(tripsApi.create({
    ...forCompany(company),
    routeId: form.routeId,
    busId: form.busId,
    date: form.date,
    departureTime: form.time,
    fares: faresOf(form.fares),
  }), {
    ...scheduleFields, date: ['date', 'pastDate'], departureTime: ['time', 'time'],
  });
  return id;
}

/** Cancelling also cancels the bookings, and the backend returns their money in full. */
export async function setTripStatus(id: string, input: TripStatusInput) {
  await renamingFields(tripsApi.setStatus(id, input), {
    reason: ['reason', 'tripReason'], delayMinutes: ['delayMinutes', 'delay'],
  });
  return null;
}

export async function changeTripBus(id: string, busId: string) {
  await renamingFields(tripsApi.changeBus(id, busId), {
    busId: ['busId', 'busInService'], ...fareFields,
  });
  return null;
}

export async function saveTripFares(id: string, fares: FareForm, parts: PartFareForm[]) {
  await renamingParts(tripsApi.update(id, {
    fares: faresOf(fares), segmentFares: segmentFaresOf(parts),
  }), fareFields);
  return null;
}

export async function setTripSales(id: string, onSale: boolean) {
  await tripsApi.update(id, { bookingEnabled: onSale });
  return null;
}
