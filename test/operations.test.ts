// The seat plans, forms and prices of the operator's dashboard.
import { expect, test } from 'vitest';
import { bookableParts } from '../src/domain/partFares.ts';
import { planFromGrid, planToGrid, startingPlan } from '../src/domain/seatPlans.ts';
import { customLayout, buildSeats } from '../src/domain/layouts.ts';
import { addDays, localDate } from '../src/domain/time.ts';
import type { BusSeatLayout, SeatClass } from '../src/types/api.ts';
import type { SeatPlan } from '../src/types/operations.ts';
import {
  busSchema, fareErrors, partErrors, routeSchema, scheduleSchema, tripSchema,
} from '../src/validators/operations.ts';

/** What the backend answers after saving the plan. */
function asSaved(plan: SeatPlan): BusSeatLayout {
  const grid = planToGrid(plan);
  const classOf = (row: number): SeatClass =>
    grid.seatClasses?.find((group) => group.rows.includes(row))?.class ?? 'standard';
  return {
    rows: grid.rows,
    columns: grid.columns,
    aisleColumns: grid.aisleColumns,
    seats: buildSeats(customLayout(plan)).map((seat) => ({
      number: seat.id, row: seat.row, column: seat.track, class: classOf(seat.row),
      available: !plan.blocked.includes(seat.id),
    })),
  } as BusSeatLayout;
}

const codes = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  Object.fromEntries((result.error?.issues ?? []).map((issue) => [issue.path.join('.'), issue.message]));

test('a seat plan comes back from the backend as it was made', () => {
  const plan: SeatPlan = {
    rows: 10, driverSide: 2, doorSide: 2, backBench: true, blocked: ['3'], vipRows: 2, premiumRows: 1,
  };
  const grid = planToGrid(plan);
  expect(grid).toMatchObject({
    capacity: 41, rows: 10, columns: 5, aisleColumns: [3], aisleSeatRows: [10],
    unavailableSeats: ['3'],
    seatClasses: [{ class: 'vip', rows: [1, 2] }, { class: 'premium', rows: [3] }],
  });
  expect(planFromGrid(asSaved(plan))).toEqual(plan);
  for (const type of ['standard', 'vip']) {
    expect(planFromGrid(asSaved(startingPlan(type)))).toEqual(startingPlan(type));
  }
});

test('a plan the editor cannot draw is not guessed', () => {
  const saved = asSaved(startingPlan('vip'));
  expect(planFromGrid({ ...saved, aisleColumns: [2, 4] })).toBeNull();
  expect(planFromGrid({ ...saved, seats: saved.seats.slice(1) })).toBeNull();
  expect(planFromGrid({
    ...saved, seats: saved.seats.map((seat) => (seat.row === 5 ? { ...seat, class: 'vip' } : seat)),
  })).toBeNull();
  expect(planFromGrid({
    ...saved, seats: saved.seats.map((seat, index) => (index ? seat : { ...seat, number: '1A' })),
  })).toBeNull();
});

test('a bus needs a name, a plate and a class', () => {
  const bus = {
    name: 'Swift', plate: 'LT 123 AB', type: 'vip', manufacturer: '', model: '', amenities: [],
  };
  expect(busSchema.safeParse(bus).success).toBe(true);
  expect(codes(busSchema.safeParse({ ...bus, name: 'S', plate: '?', type: '' })))
    .toEqual({ name: 'busName', plate: 'plate', type: 'required' });
});

test('stops go in the order of travel, each at its own station', () => {
  const stop = { stationId: 's3', km: '60', minutes: '', boarding: true, dropping: true };
  const route = {
    name: '', origin: 's1', destination: 's2', distanceKm: '240', durationMinutes: '240', stops: [stop],
  };
  expect(routeSchema.safeParse(route).success).toBe(true);
  expect(codes(routeSchema.safeParse({ ...route, destination: 's1' })).destination).toBe('sameCity');
  expect(codes(routeSchema.safeParse({
    ...route,
    stops: [
      stop, { ...stop, km: '50' }, { ...stop, stationId: 's1', km: '70' },
      { ...stop, stationId: 's4', km: '240' },
    ],
  }))).toEqual({
    'stops.1.stationId': 'stationRepeated', 'stops.1.km': 'stopOrder',
    'stops.2.stationId': 'stationRepeated', 'stops.3.km': 'stopOrder',
  });
});

test('every class of seat on the bus needs a price', () => {
  const fares = { standard: '5000', premium: '', vip: '50' };
  expect(fareErrors(fares, ['standard'])).toEqual({});
  expect(fareErrors(fares, ['standard', 'premium', 'vip'])).toEqual({ premium: 'fare', vip: 'fare' });
});

test('a part of the route needs a place and at least one price', () => {
  const none = { standard: '', premium: '', vip: '' };
  expect(partErrors([
    { from: 'Douala', to: 'Edéa', fares: { ...none, vip: '3000' } },
    { from: '', to: '', fares: none },
    { from: 'Edéa', to: 'Yaoundé', fares: { ...none, standard: '10' } },
  ], ['standard', 'vip'])).toEqual({
    'parts.1.route': 'required', 'parts.1.fares.standard': 'partFare', 'parts.2.fares.standard': 'fare',
  });
});

test('parts of a route follow where passengers get on and off', () => {
  const stop = (city: string, boarding = true, dropping = true) => ({ city, boarding, dropping });
  expect(bookableParts([
    stop('Douala', true, false), stop('Edéa'), stop('Boumnyébel', false), stop('Yaoundé', false),
  ]).map(({ from, to }) => `${from}-${to}`))
    .toEqual(['Douala-Edéa', 'Douala-Boumnyébel', 'Edéa-Boumnyébel', 'Edéa-Yaoundé']);
  expect(bookableParts([stop('Douala', true, false), stop('Yaoundé', false)])).toEqual([]);
});

test('schedules and trips check their days', () => {
  const today = localDate();
  const schedule = {
    routeId: 'r', busId: 'b', time: '08:00', durationMinutes: '', runs: 'weekly', days: [1],
    dates: [] as string[], from: today, until: '', parts: [] as unknown[],
    fares: { standard: '5000', premium: '', vip: '' }, opensDays: '30', closesMinutes: '30',
  };
  const weekly = scheduleSchema(() => ['standard']);
  expect(weekly.safeParse(schedule).success).toBe(true);
  expect(codes(weekly.safeParse({
    ...schedule, days: [], until: addDays(today, -1), opensDays: '0',
  }))).toEqual({ days: 'days', until: 'endDate', opensDays: 'bookingWindow' });
  // Chosen dates need no weekdays or first day.
  const dated = {
    ...schedule, runs: 'dates', days: [], from: '',
  };
  expect(codes(weekly.safeParse(dated))).toEqual({ dates: 'dates' });
  expect(weekly.safeParse({ ...dated, dates: [today] }).success).toBe(true);
  const { routeId, busId, time, fares } = schedule;
  expect(codes(tripSchema(() => ['standard']).safeParse({
    routeId, busId, time, fares, date: addDays(today, -1),
  }))).toEqual({ date: 'pastDate' });
});
