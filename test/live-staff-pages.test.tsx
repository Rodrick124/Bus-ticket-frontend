// @vitest-environment jsdom
// The staff pages that work with a backend, opened in the real app.
import {
  fireEvent, screen, waitFor, within,
} from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { addDays, localDate } from '../src/domain/time.ts';
import { setAccessToken } from '../src/services/api.ts';
import { openApp, resetApp, SLOW, t, where } from './helpers/app.tsx';
import { BOOKING, type Call, passenger, startBackend, TRIP, tripView } from './helpers/backend.ts';

// Before config.ts loads, which decides once.
vi.hoisted(() => vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:5000/api/v1'));

beforeEach(() => {
  resetApp();
  setAccessToken(null);
});

const bus = {
  id: 'b1', name: 'Swift', type: 'vip', registrationNumber: 'LT 1', manufacturer: null, model: null,
  capacity: 40, totalSeats: 40, bookableSeats: 40, bookableByClass: { standard: 40 }, amenities: [],
  images: [], status: 'active', statusReason: null,
};
const managedTrip = {
  id: TRIP, routeName: 'Douala → Yaoundé', serviceDate: tripView.serviceDate,
  departureAt: tripView.departureAt, expectedDepartureAt: tripView.departureAt, status: 'scheduled',
  delayMinutes: 0, statusReason: null, fares: { standard: 5000 }, bookableSeats: 40, bookedSeats: 1,
  bookingEnabled: true, bus: { id: 'b1', name: 'Swift', registrationNumber: 'LT 1', type: 'vip' },
};

/** The backend for a member of staff. `rest` comes first. */
function staffBackend(role: 'operator' | 'agent', rest: (call: Call) => ReturnType<
  NonNullable<NonNullable<Parameters<typeof startBackend>[0]>['override']>> = () => undefined) {
  const user = {
    ...passenger, id: 'staff', fullName: 'Staff Test', role, operatorId: 'op1',
  };
  return startBackend({
    override: (call) => {
      const own = rest(call);
      if (own) return own;
      const at = `${call.method} ${call.url}`;
      if (at === 'post /auth/refresh-token') return { data: { accessToken: 'token', user } };
      if (at === 'get /auth/me') return { data: user };
      if (at === 'get /buses') return { data: [bus] };
      if (at === `get /trips/${TRIP}` && role === 'operator') return { data: managedTrip };
      return undefined;
    },
  });
}

test('an operator sees the buses of the company, and none of the demo', async () => {
  const { find } = staffBackend('operator');
  const { user } = openApp('/operator/fleet');
  expect(await screen.findByText('Swift', {}, SLOW)).toBeInTheDocument();
  expect(screen.getByText(t('busAdmin.count', { count: 1 }))).toBeInTheDocument();
  expect(screen.queryByText(t('agency.drivers'))).toBeNull();
  await user.click(screen.getByRole('button', { name: t('agency.addBus') }));
  await user.click(screen.getByRole('button', { name: t('agency.save') }));
  expect(await screen.findByText(t('validation.busName'))).toBeInTheDocument();
  expect(find('post', '/buses')).toHaveLength(0);
});

test('cancelling a trip asks first, and sends the reason', async () => {
  const { find } = staffBackend('operator', ({ method }) => (method === 'patch' ? { data: managedTrip } : undefined));
  const { user } = openApp(`/operator/trips/${TRIP}`);
  const button = await screen.findByRole('button', { name: t('agency.cancelTrip') }, SLOW);
  const form = button.closest('form')!;
  await user.type(within(form).getByRole('textbox'), 'Engine problem');
  await user.click(button);
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText(t('tripAdmin.cancelSeats', { count: 1 }))).toBeInTheDocument();
  expect(find('patch', `/trips/${TRIP}/status`)).toHaveLength(0);
  await user.click(within(dialog).getByRole('button', { name: t('agency.yesCancel') }));
  await waitFor(() => expect(find('patch', `/trips/${TRIP}/status`)[0]?.body)
    .toEqual({ status: 'cancelled', reason: 'Engine problem' }));
});

test('an agent takes the passenger list, without the controls of a manager', async () => {
  staffBackend('agent');
  openApp(`/agent/trips/${TRIP}`);
  expect(await screen.findByText(/Ama Test/, {}, SLOW)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: t('agency.cancelTrip') })).toBeNull();
  expect(screen.queryByText(t('tripAdmin.delay'))).toBeNull();
});

test('an agent sells a seat for cash', async () => {
  const { find } = staffBackend('agent');
  const { user } = openApp(`/agent/new-booking?trip=${TRIP}`);
  await user.click(await screen.findByRole('button', { name: /^Seat 1A/ }, SLOW));
  const sell = screen.getByRole('button', { name: t('counterSale.sell') });
  await user.click(sell);
  // Nothing is held for a customer without a name.
  expect(find('post', `/trips/${TRIP}/seat-locks`)).toHaveLength(0);
  await user.type(screen.getByLabelText(t('account.name')), 'Ama Test');
  await user.type(screen.getByLabelText(t('account.phone')), '677123456');
  await user.click(sell);
  await waitFor(() => expect(where()).toBe('/agent/reservations/BK-TEST1'), SLOW);
  expect(find('post', '/bookings')[0]!.body).toMatchObject({ paymentMethod: 'cash' });
});

const end = (id: string, city: string) => ({ city, station: { id, name: `Gare ${city}`, code: id } });
const route = {
  id: 'r1', operatorId: 'op1', operator: null, name: 'Douala → Yaoundé',
  origin: end('s1', 'Douala'), destination: end('s2', 'Yaoundé'),
  stops: [{
    id: 'stop1', order: 1, ...end('s3', 'Edéa'), distanceFromOriginKm: 60, minutesFromOrigin: 60,
    allowBoarding: true, allowDropping: true,
  }],
  distanceKm: 240, estimatedDurationMinutes: 240, status: 'active',
};

test('a schedule on chosen dates gets its trips up to the last one', async () => {
  const first = addDays(localDate(), 40);
  const last = addDays(localDate(), 60);
  const { find } = staffBackend('operator', ({ method, url, body }) => {
    if (url === '/routes/managed') return { data: [route] };
    if (method !== 'post' || !url.startsWith('/schedules')) return undefined;
    return {
      data: url === '/schedules' ? {
        id: 'c1', name: null, route: { id: 'r1', name: route.name }, bus: { id: 'b1', name: 'Swift', registrationNumber: 'LT 1' },
        status: 'active', generatedUntil: null, validFrom: first, validUntil: last, ...body,
      } : { created: [{}, {}], conflicts: [] },
    };
  });
  const { user } = openApp('/operator/schedules');
  await user.click(await screen.findByRole('button', { name: t('agency.addSchedule') }, SLOW));
  const form = within(screen.getByRole('form', { name: t('agency.addSchedule') }));
  await user.selectOptions(form.getByLabelText(t('scheduleAdmin.route')), 'r1');
  await user.selectOptions(form.getByLabelText(t('agency.bus')), 'b1');
  fireEvent.change(form.getByLabelText(t('trip.departure')), { target: { value: '07:30' } });
  await user.type(form.getByLabelText(t('scheduleAdmin.fare', { class: t('seatClass.standard') })), '5000');
  await user.click(form.getByLabelText(t('scheduleRuns.dates')));
  await user.click(form.getByRole('button', { name: t('partFares.add') }));
  await user.click(form.getByRole('button', { name: t('agency.save') }));
  // Neither the dates nor the part of the route is filled in.
  expect(await form.findByText(t('validation.dates'))).toBeInTheDocument();
  expect(form.getByText(t('validation.partFare'))).toBeInTheDocument();
  expect(find('post', '/schedules')).toHaveLength(0);

  for (const day of [last, first]) {
    fireEvent.change(form.getByLabelText(t('scheduleDates.day')), { target: { value: day } });
    await user.click(form.getByRole('button', { name: t('scheduleDates.add') }));
  }
  await user.selectOptions(form.getByLabelText(t('partFares.part')), 'Douala>Edéa');
  await user.type(form.getAllByLabelText(t('scheduleAdmin.fare', { class: t('seatClass.standard') }))[1]!, '2000');
  await user.click(form.getByRole('button', { name: t('agency.save') }));
  await waitFor(() => expect(find('post', '/schedules')[0]?.body).toMatchObject({
    recurrence: { type: 'dates', dates: [first, last] },
    segmentFares: [{ fromCity: 'Douala', toCity: 'Edéa', fares: { standard: 2000 } }],
  }));
  // Weekly schedules get 30 days, which would leave out both of these.
  await waitFor(() => expect(find('post', '/schedules/c1/generate-trips')[0]?.body).toEqual({ to: last }));
});

test('an operator sees the payments of the company, without a choice of company', async () => {
  const { find } = staffBackend('operator', ({ method, url }) => (method === 'get' && url === '/payments' ? {
    data: [{
      id: 'p1', reference: 'PAY-1', bookingId: BOOKING, userId: null, method: 'cash', amount: 6000,
      status: 'successful', settlement: 'booking_confirmed', createdAt: tripView.departureAt,
    }],
  } : undefined));
  openApp('/operator/payments');
  expect(await screen.findByText('PAY-1', {}, SLOW)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'BK-TEST1' })).toHaveAttribute('href', '/operator/reservations/BK-TEST1');
  expect(screen.queryByLabelText(t('trip.agency'))).toBeNull();
  expect(find('get', '/payments')[0]!.params).not.toHaveProperty('operator');
});

test('an agent can add an ID number, and a wrong one is not sent', async () => {
  const { find } = staffBackend('agent');
  const { user } = openApp(`/agent/new-booking?trip=${TRIP}`);
  await user.click(await screen.findByRole('button', { name: /^Seat 1A/ }, SLOW));
  await user.type(screen.getByLabelText(t('account.name')), 'Ama Test');
  await user.type(screen.getByLabelText(t('account.phone')), '677123456');
  const id = screen.getByLabelText(t('passengerId.seat', { seat: '1A' }));
  await user.type(id, '12?4');
  await user.click(screen.getByRole('button', { name: t('counterSale.sell') }));
  expect(await screen.findByText(t('validation.idNumber'))).toBeInTheDocument();
  expect(find('post', `/trips/${TRIP}/seat-locks`)).toHaveLength(0);
  await user.clear(id);
  await user.type(id, 'CM 1234');
  await user.click(screen.getByRole('button', { name: t('counterSale.sell') }));
  await waitFor(() => expect(find('post', '/bookings')[0]?.body!.passengers)
    .toEqual([{ seat: '1A', fullName: 'Ama Test', idNumber: 'CM 1234' }]));
});
