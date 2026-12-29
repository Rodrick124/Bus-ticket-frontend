// Zod schemas for the forms on buses, routes, schedules and trips. The messages are validation
// codes, as in operator.ts, and the limits are the backend's.
import { z } from 'zod';
import { isValidDate, localDate } from '../domain/time.ts';
import {
  BUS_TYPES, SEAT_CLASSES, type FareForm, type PartFareForm, type SeatClass,
} from '../types/operations.ts';

const optional = (max: number) => z.string().trim().max(max, 'tooLong');

const isWhole = (value: string, min: number, max: number) =>
  /^\d+$/.test(value.trim()) && Number(value) >= min && Number(value) <= max;
const whole = (min: number, max: number, code: string) =>
  z.string().refine((value) => isWhole(value, min, max), code);
const optionalWhole = (min: number, max: number, code: string) =>
  z.string().refine((value) => !value.trim() || isWhole(value, min, max), code);
const date = z.string().refine(isValidDate, 'date');

const MINUTES = [10, 10_080] as const;

export const busSchema = z.object({
  name: z.string().trim().min(2, 'busName').max(100, 'busName'),
  plate: z.string().trim().regex(/^[A-Za-z0-9 -]{3,20}$/, 'plate'),
  type: z.enum(BUS_TYPES as [string, ...string[]], { error: 'required' }),
  manufacturer: optional(100),
  model: optional(100),
  amenities: z.array(z.string()),
  seatModel: z.string().optional(),
});

export type BusValues = z.infer<typeof busSchema>;

const stopSchema = z.object({
  id: z.string().optional(),
  stationId: z.string().min(1, 'station'),
  km: optionalWhole(1, 5000, 'distance'),
  minutes: optionalWhole(1, MINUTES[1], 'journeyMinutes'),
  boarding: z.boolean(),
  dropping: z.boolean(),
});

/** Stops must be in the order of travel, and use each station once. */
export const routeSchema = z.object({
  name: z.string().trim().refine((value) => !value || (value.length >= 2 && value.length <= 120), 'routeName'),
  origin: z.string().min(1, 'station'),
  destination: z.string().min(1, 'station'),
  distanceKm: whole(1, 5000, 'distance'),
  durationMinutes: whole(...MINUTES, 'journeyMinutes'),
  stops: z.array(stopSchema).max(20),
}).superRefine((route, context) => {
  const fail = (path: (string | number)[], message: string) =>
    context.addIssue({ code: 'custom', path, message });
  if (route.origin && route.origin === route.destination) fail(['destination'], 'sameCity');
  const used = new Set([route.origin, route.destination]);
  const last = { km: 0, minutes: 0 };
  const total = { km: Number(route.distanceKm), minutes: Number(route.durationMinutes) };
  route.stops.forEach((stop, index) => {
    if (used.has(stop.stationId)) fail(['stops', index, 'stationId'], 'stationRepeated');
    used.add(stop.stationId);
    for (const key of ['km', 'minutes'] as const) {
      if (!stop[key].trim()) continue;
      const value = Number(stop[key]);
      if (value <= last[key] || value >= total[key]) fail(['stops', index, key], 'stopOrder');
      last[key] = Math.max(last[key], value);
    }
  });
});

export type RouteValues = z.infer<typeof routeSchema>;

export const emptyFares: FareForm = { standard: '', premium: '', vip: '' };

const fares = z.object({ standard: z.string(), premium: z.string(), vip: z.string() });

/** The first problem of each price. A bus needs one for every class of seat it sells. */
export function fareErrors(form: FareForm, classes: readonly SeatClass[]) {
  const errors: Partial<Record<SeatClass, string>> = {};
  for (const seatClass of SEAT_CLASSES) {
    if (classes.includes(seatClass) && !isWhole(form[seatClass], 100, 1_000_000)) {
      errors[seatClass] = 'fare';
    }
  }
  return errors;
}

/**
 * The first problem of each price for a part of the route, by the name of its field. A class
 * without a price costs its share by distance, but a part needs at least one.
 */
export function partErrors(parts: PartFareForm[], classes: readonly SeatClass[]) {
  const errors: Record<string, string> = {};
  parts.forEach(({ from, fares: form }, index) => {
    const used = SEAT_CLASSES.filter((id) => classes.includes(id));
    if (!from) errors[`parts.${index}.route`] = 'required';
    for (const id of used) {
      if (form[id].trim() && !isWhole(form[id], 100, 1_000_000)) errors[`parts.${index}.fares.${id}`] = 'fare';
    }
    if (used[0] && used.every((id) => !form[id].trim())) errors[`parts.${index}.fares.${used[0]}`] = 'partFare';
  });
  return errors;
}

/** `classesOf` gives the seat classes of a bus by its ID. */
const checkFares = (
  classesOf: (busId: string) => readonly SeatClass[],
) => ({ busId, fares: form }: { busId: string; fares: FareForm }, context: z.RefinementCtx) => {
  for (const [seatClass, message] of Object.entries(fareErrors(form, classesOf(busId)))) {
    context.addIssue({ code: 'custom', path: ['fares', seatClass], message });
  }
};

export const MOST_DATES = 366;

export const scheduleSchema = (
  classesOf: (busId: string) => readonly SeatClass[],
) => z.object({
  routeId: z.string().min(1, 'required'),
  busId: z.string().min(1, 'required'),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time'),
  durationMinutes: optionalWhole(...MINUTES, 'journeyMinutes'),
  runs: z.enum(['weekly', 'dates']),
  days: z.array(z.number()),
  dates: z.array(z.string()).max(MOST_DATES),
  from: z.string(),
  until: z.string(),
  fares,
  parts: z.array(z.object({ from: z.string(), to: z.string(), fares })).max(50),
  opensDays: whole(0, 365, 'bookingWindow'),
  closesMinutes: whole(0, 1440, 'bookingWindow'),
}).superRefine((form, context) => {
  const fail = (path: string, message: string) => context.addIssue({
    code: 'custom', path: path.split('.').map((part) => (/^\d+$/.test(part) ? Number(part) : part)), message,
  });
  checkFares(classesOf)(form, context);
  Object.entries(partErrors(form.parts, classesOf(form.busId)))
    .forEach(([path, message]) => fail(path, message));
  if (form.runs === 'dates') {
    if (!form.dates.length) fail('dates', 'dates');
  } else {
    if (!form.days.length) fail('days', 'days');
    if (!isValidDate(form.from)) fail('from', 'date');
    if (form.until && !isValidDate(form.until)) fail('until', 'date');
    else if (form.until && form.until < form.from) fail('until', 'endDate');
  }
  if (Number(form.opensDays) * 1440 <= Number(form.closesMinutes)) {
    fail('opensDays', 'bookingWindow');
  }
});

export type ScheduleValues = z.infer<ReturnType<typeof scheduleSchema>>;

export const tripSchema = (classesOf: (busId: string) => readonly SeatClass[]) => z.object({
  routeId: z.string().min(1, 'required'),
  busId: z.string().min(1, 'required'),
  date: date.refine((value) => value >= localDate(), 'pastDate'),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'time'),
  fares,
}).superRefine(checkFares(classesOf));

export type TripValues = z.infer<ReturnType<typeof tripSchema>>;
