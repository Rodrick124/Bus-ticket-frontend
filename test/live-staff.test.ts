// @vitest-environment jsdom
// What operators and agents do with a backend, against a stand-in for its answers.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { AxiosError } from 'axios';
import {
  findReservations, getAgentSales, getManifest, getOperatorCharts, getOperatorReport, sellAtCounter,
  updateReservation,
} from '../src/api/liveCounter.ts';
import {
  listDepartures, saveBus, saveRoute, saveSchedule, saveTripFares, setTripStatus,
} from '../src/api/liveOperations.ts';
import { setViewer } from '../src/api/liveViewer.ts';
import { localDate } from '../src/domain/time.ts';
import { http, setAccessToken } from '../src/services/api.ts';
import type { CounterSale, RouteForm } from '../src/types/operations.ts';
import { BOOKING, type Call, LOCK, startBackend, TRIP } from './helpers/backend.ts';

const originalAdapter = http.defaults.adapter;
beforeEach(() => {
  sessionStorage.clear();
  setAccessToken('token');
  setViewer({ id: 'staff', role: 'operator' });
});
afterEach(() => {
  http.defaults.adapter = originalAdapter;
  setViewer(null);
});

const end = (id: string, city: string) => ({ city, station: { id, name: `Gare ${city}`, code: id } });
const routeView = {
  id: 'r1', operatorId: 'op1', operator: null, name: 'Douala → Yaoundé',
  origin: end('s1', 'Douala'), destination: end('s2', 'Yaoundé'),
  stops: [{
    id: 'stop1', order: 1, ...end('s3', 'Edéa'), distanceFromOriginKm: 60, minutesFromOrigin: 60,
    allowBoarding: true, allowDropping: true,
  }],
  distanceKm: 240, estimatedDurationMinutes: 240, status: 'active',
};
const routeForm: RouteForm = {
  name: '', origin: 's1', destination: 's2', distanceKm: '400', durationMinutes: '240',
  stops: [{
    id: 'stop1', stationId: 's3', km: '350', minutes: '60', boarding: true, dropping: true,
  }],
};
const busForm = {
  name: ' Swift ', plate: 'lt 1 ab', type: 'vip' as const, manufacturer: '', model: '',
  amenities: ['airConditioning', 'wifi'],
};
const taken = {
  status: 409, message: 'Taken', errors: [{ field: 'registrationNumber', message: 'Taken' }],
};

test('a new bus is sent with the usual seats, and a used plate is shown on its field', async () => {
  const { find } = startBackend({
    override: ({ method, url }) => (method === 'post' && url === '/buses' ? taken : undefined),
  });
  await expect(saveBus(busForm)).rejects.toMatchObject({ fields: { plate: 'plate' } });
  const body = find('post', '/buses')[0]!.body!;
  expect(body).toMatchObject({
    name: 'Swift', registrationNumber: 'LT 1 AB', type: 'vip',
    amenities: ['air_conditioning', 'wifi'], rows: 11, columns: 4, capacity: 34,
  });
  expect(body.seatLayout).toMatchObject({ aisleColumns: [3], aisleSeatRows: [11] });
});

test('a new bus can start as one of the standard buses', async () => {
  const { find } = startBackend({
    override: ({ method, url }) => (method === 'post' && url === '/buses' ? taken : undefined),
  });
  await expect(saveBus({ ...busForm, seatModel: '70_seater' })).rejects.toThrow();
  const body = find('post', '/buses')[0]!.body!;
  expect(body).toMatchObject({ seatModel: '70_seater' });
  // The backend refuses its own rows and aisles next to a model.
  for (const name of ['capacity', 'rows', 'columns', 'seatLayout']) expect(body).not.toHaveProperty(name);
});

test('a longer route gets its new length before the stops that need it', async () => {
  const { calls } = startBackend({
    override: ({ url }) => (url.startsWith('/routes/r1') ? { data: routeView } : undefined),
  });
  await saveRoute(routeForm, 'r1');
  const changes = calls.filter(({ method }) => method !== 'get');
  expect(changes).toHaveLength(3);
  expect(changes[0]!.body).toEqual({ distanceKm: 400, estimatedDurationMinutes: 240 });
  expect(changes[1]!.url).toContain('/stops');
  expect(JSON.stringify(changes[1]!.body)).toContain('"distanceFromOriginKm":350');
  expect(changes[2]!.body).toMatchObject({ distanceKm: 400 });
});

test('stops the backend refuses leave the route as it was', async () => {
  const { calls } = startBackend({
    override: ({ url }) => {
      if (url.includes('/stops')) {
        return {
          status: 422, errors: [{ field: 'stops[0].distanceFromOriginKm', message: 'Too far' }],
        };
      }
      return url.startsWith('/routes/r1') ? { data: routeView } : undefined;
    },
  });
  await expect(saveRoute(routeForm, 'r1')).rejects.toMatchObject({
    fields: { 'stops.0.km': 'stopOrder' },
  });
  expect(calls.at(-1)!.body).toEqual({ distanceKm: 240, estimatedDurationMinutes: 240 });
});

test('a schedule runs on chosen dates, with prices for part of the route', async () => {
  const { find } = startBackend({
    override: ({ url }) => (url.startsWith('/schedules') ? {
      data: {
        id: 'c1', name: null, route: null, bus: null, departureTime: '08:00', durationMinutes: null,
        recurrence: { type: 'dates', dates: ['2027-01-02'] }, validFrom: null, validUntil: null,
        fares: { standard: 5000 }, bookingOpensDaysBefore: 30, bookingClosesMinutesBefore: 30,
        segmentFares: [{
          fromCity: 'Douala', toCity: 'Edéa', fares: { standard: 2000, premium: null, vip: null },
        }],
        status: 'active', generatedUntil: null,
      },
    } : undefined),
  });
  const saved = await saveSchedule({
    routeId: 'r1', busId: 'b1', time: '08:00', durationMinutes: '', runs: 'dates', days: [1],
    dates: ['2027-01-02'], from: '', until: '', fares: { standard: '5000', premium: '', vip: '' },
    parts: [{ from: 'Douala', to: 'Edéa', fares: { standard: '2000', premium: '', vip: '' } }],
    opensDays: '30', closesMinutes: '30',
  }, 'c1');
  const { body } = find('patch', '/schedules/c1')[0]!;
  expect(body).not.toHaveProperty('validFrom');
  expect(body).toMatchObject({
    durationMinutes: null,
    fares: { standard: 5000 },
    recurrence: { type: 'dates', dates: ['2027-01-02'] },
    segmentFares: [{ fromCity: 'Douala', toCity: 'Edéa', fares: { standard: 2000 } }],
  });
  expect(saved).toMatchObject({
    dates: ['2027-01-02'], days: [], parts: [{ from: 'Douala', to: 'Edéa', fares: { standard: 2000 } }],
  });
});

test('a part of the route that can no longer be booked is shown on its own price', async () => {
  startBackend({
    override: ({ method }) => (method === 'patch' ? {
      status: 422, errors: [{ field: 'segmentFares[1]', message: 'x' }, { field: 'fares.vip', message: 'x' }],
    } : undefined),
  });
  const fares = { standard: '5000', premium: '', vip: '' };
  await expect(saveTripFares(TRIP, fares, [{ from: 'Douala', to: 'Kribi', fares }]))
    .rejects.toMatchObject({ fields: { 'parts.1.route': 'part', 'fares.vip': 'fare' } });
});

test('ID numbers can be corrected and taken away', async () => {
  const { find } = startBackend({
    override: ({ method }) => (method === 'patch' ? {
      status: 422, errors: [{ field: 'passengers.1.idNumber', message: 'x' }],
    } : undefined),
  });
  await expect(updateReservation(BOOKING, {
    names: { '1A': 'Ama Test', '1B': 'Ben Test' }, ids: { '1A': '', '1B': ' 12?4 ' },
    contact: { name: 'Ama Test', phone: '677123456', email: '' },
  })).rejects.toMatchObject({ fields: { 'id-1B': 'idNumber' } });
  expect(find('patch', `/bookings/${BOOKING}`)[0]!.body!.passengers).toEqual([
    { seat: '1A', fullName: 'Ama Test', idNumber: '' }, { seat: '1B', fullName: 'Ben Test', idNumber: '12?4' },
  ]);
});

test('the overview works out how full each bus was, without cancelled trips', async () => {
  const swift = { id: 'b1', name: 'Swift', registrationNumber: 'LT 1' };
  const { find } = startBackend({
    override: ({ url }) => {
      if (url.startsWith('/reports/')) return { data: { rows: [] } };
      return url === '/trips/managed' ? {
        data: [
          { status: 'completed', bus: swift, bookedSeats: 10, bookableSeats: 40 },
          { status: 'scheduled', bus: swift, bookedSeats: 20, bookableSeats: 40 },
          { status: 'cancelled', bus: swift, bookedSeats: 0, bookableSeats: 40 },
          { status: 'completed', bus: { ...swift, id: 'b2', name: 'Eagle' }, bookedSeats: 30, bookableSeats: 40 },
        ],
      } : undefined;
    },
  });
  const { buses } = await getOperatorCharts();
  expect(buses).toMatchObject([
    { name: 'Eagle', rate: 75 }, { name: 'Swift', booked: 30, sellable: 80, rate: 37.5 },
  ]);
  expect(find('get', '/trips/managed')[0]!.params).toMatchObject({ dateTo: localDate() });
});

test('a delay without its details shows which are missing', async () => {
  startBackend({
    override: ({ method }) => (method === 'patch' ? {
      status: 422,
      errors: [{ field: 'reason', message: 'x' }, { field: 'delayMinutes', message: 'x' }],
    } : undefined),
  });
  await expect(setTripStatus(TRIP, { status: 'delayed' }))
    .rejects.toMatchObject({ fields: { reason: 'tripReason', delayMinutes: 'delay' } });
});

const agentDay = {
  date: localDate(), sales: { bookings: 1, seatsSold: 1 },
  cash: { received: 6000, refundsPaidOut: 1000, inHand: 5000 }, mobileMoney: { received: 0 },
  trips: [{
    id: TRIP, routeName: 'Douala → Yaoundé', status: 'delayed',
    scheduledAt: '2026-12-25T07:00:00.000Z', expectedAt: '2026-12-25T07:30:00.000Z',
    bus: { name: 'Swift', registrationNumber: 'LT 1' }, bookedSeats: 1, bookableSeats: 40,
  }],
};

test('agents get the departures of their station, and managers all of them', async () => {
  const { find } = startBackend({
    override: ({ url }) => (url === '/agent/dashboard' ? { data: agentDay } : undefined),
  });
  await listDepartures('2026-12-25');
  expect(find('get', '/agent/dashboard')).toHaveLength(0);
  setViewer({ id: 'staff', role: 'agent' });
  const [trip] = await listDepartures('2026-12-25');
  expect(trip).toMatchObject({ id: TRIP, delayMinutes: 30, booked: 1, sellable: 40 });
});

test('bookings are found by a whole phone number, or by name and reference', async () => {
  const { find } = startBackend();
  const search = { status: 'paid' as const, when: '' as const, company: '', page: 2 };
  await findReservations({ ...search, query: '677 12 34 56' });
  await findReservations({ ...search, query: 'Ama' });
  const [byPhone, byName] = find('get', '/bookings');
  expect(byPhone!.params).toMatchObject({ phone: '677 12 34 56', status: 'confirmed', page: 2 });
  expect(byPhone!.params).not.toHaveProperty('search');
  expect(byName!.params).toMatchObject({ search: 'Ama' });
});

const sale = {
  trip: { id: TRIP, from: { id: 'douala' }, to: { id: 'yaounde' } },
  seats: ['1A', '1B'],
  names: { '1A': 'Ben Test', '1B': ' ' },
  ids: { '1A': ' 1122 ', '1B': '' },
  contact: { name: 'Ama Test', phone: '677123456', email: '' },
  paid: true,
} as unknown as CounterSale;

test('a counter sale books held seats for cash, and a lost answer is asked for once more', async () => {
  let tries = 0;
  const { find } = startBackend({
    override: ({ method, url }: Call) => {
      if (method === 'post' && url === '/bookings') {
        tries += 1;
        if (tries === 1) throw new AxiosError('Network Error', 'ERR_NETWORK');
      }
      return undefined;
    },
  });
  await expect(sellAtCounter(sale, 'key-1')).resolves.toEqual({ reference: 'BK-TEST1' });
  const booked = find('post', '/bookings');
  expect(booked).toHaveLength(2);
  expect(booked.map(({ headers }) => headers['Idempotency-Key'])).toEqual(['key-1', 'key-1']);
  expect(booked[1]!.body).toMatchObject({
    lockId: LOCK, paymentMethod: 'cash',
    passengers: [{ seat: '1A', fullName: 'Ben Test', idNumber: '1122' }, { seat: '1B', fullName: 'Ama Test' }],
  });
  expect(booked[1]!.body!.contact).not.toHaveProperty('email');
});

test('a refused sale lets the seats go', async () => {
  const { find } = startBackend({
    override: ({ method, url }) => (method === 'post' && url === '/bookings' ? {
      status: 422, errors: [{ field: 'contact.phone', message: 'Bad' }],
    } : undefined),
  });
  await expect(sellAtCounter({ ...sale, paid: false }, 'key-2'))
    .rejects.toMatchObject({ code: 'VALIDATION' });
  expect(find('post', '/bookings')[0]!.body).not.toHaveProperty('paymentMethod');
  expect(find('delete', `/seat-locks/${LOCK}`)).toHaveLength(1);
});

test('the passenger list shows who is on board', async () => {
  const { setStatus } = startBackend({
    override: ({ url }) => (url === '/tickets' ? {
      data: [{
        id: 't1', ticketNumber: 'TK-0001', bookingId: BOOKING,
        seats: [{ seat: '1A', fullName: 'Ama Test', boarding: { at: '2026-12-25T07:00:00Z' } }],
      }],
    } : undefined),
  });
  setStatus('confirmed');
  const { rows, manage, trip } = await getManifest(TRIP);
  // The public view of a trip has no controls.
  expect(manage).toBeNull();
  expect(trip).toMatchObject({ booked: 1, sellable: null });
  expect(rows).toMatchObject([{
    reference: 'BK-TEST1', status: 'paid', ticketNumber: 'TK-0001',
    passengers: [{ seat: '1A', name: 'Ama Test', boarded: true }],
  }]);
});

test('daily sales count the payments this agent took that day', async () => {
  setViewer({ id: 'staff', role: 'agent' });
  const now = new Date().toISOString();
  const payment = {
    id: 'p1', reference: 'PAY-1', bookingId: BOOKING, userId: null, initiatedBy: 'staff',
    method: 'cash', amount: 8000, status: 'successful', settlement: 'booking_confirmed',
    completedAt: now, createdAt: now, updatedAt: now, nextAction: null,
  };
  startBackend({
    override: ({ url }) => {
      if (url === '/agent/dashboard') return { data: agentDay };
      return url === '/payments' ? {
        data: [
          payment,
          { ...payment, id: 'p2', reference: 'PAY-2', initiatedBy: 'someone-else' },
          { ...payment, id: 'p3', reference: 'PAY-3', settlement: null },
          { ...payment, id: 'p4', reference: 'PAY-4', completedAt: '2020-01-01T10:00:00Z' },
        ],
      } : undefined;
    },
  });
  const sales = await getAgentSales(localDate());
  expect(sales).toMatchObject({ bookings: 1, cash: 6000, digital: 0, total: 6000, refunds: 1000 });
  expect(sales.transactions).toMatchObject([{
    receipt: 'PAY-1', method: 'cash', amount: 8000, reference: 'BK-TEST1', passenger: 'Ama Test',
  }]);
});

test('a report counts refunded bookings as cancelled', async () => {
  const { calls } = startBackend({
    override: ({ url }) => {
      if (url === '/operator/dashboard') {
        return {
          data: {
            trips: { trips: 3, cancelledTrips: 1, bookedSeats: 30, bookableSeats: 120, rate: 25 },
          },
        };
      }
      if (!url.startsWith('/reports/')) return undefined;
      if (url.endsWith('/trips')) {
        return {
          data: {
            rows: [{
              tripId: TRIP, routeName: 'Douala → Yaoundé', operator: 'Fresh Lines',
              departure: '2026-12-25 07:30', status: 'completed', bookings: 2, seats: 20, fares: 100000,
              bookableSeats: 40, occupancy: 50,
            }],
          },
        };
      }
      const period = localDate().slice(0, 7);
      if (url.endsWith('/revenue')) {
        return {
          data: {
            rows: [{ period, payments: 2, gross: 9000, refunds: 1000, net: 8000 }],
            totals: { gross: 9000, refunds: 1000, net: 8000 },
          },
        };
      }
      if (url.endsWith('/bookings')) {
        return {
          data: { rows: [{ period, bookings: 4, seats: 5, cancelled: 1, refunded: 2, expired: 1 }] },
        };
      }
      return { data: { rows: [], totals: {} } };
    },
  });
  const report = await getOperatorReport('month');
  expect(report.rows).toMatchObject([{ gross: 9000, cancelled: 3, expired: 1, seats: 5 }]);
  expect(report.occupancy).toEqual({
    trips: 3, cancelled: 1, booked: 30, sellable: 120, rate: 25,
  });
  expect(report.trips).toMatchObject([{ id: TRIP, seats: 20, sellable: 40, occupancy: 50 }]);
  expect(report.rows[0]!.start).toBe(`${localDate().slice(0, 7)}-01`);
  expect(calls[0]!.params.dateFrom).toMatch(/-01$/);
});
