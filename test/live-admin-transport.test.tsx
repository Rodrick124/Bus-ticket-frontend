// @vitest-environment jsdom
// Administrators on the operators' pages: they choose a company, and everything they load or add is
// for that one.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { setAccessToken } from '../src/services/api.ts';
import { openApp, resetApp, SLOW, t, where } from './helpers/app.tsx';
import { type Call, passenger, startBackend, TRIP, tripView } from './helpers/backend.ts';

// Before config.ts loads, which decides once.
vi.hoisted(() => vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:5000/api/v1'));

beforeEach(() => {
  resetApp();
  setAccessToken(null);
});

const bus = (operator: unknown) => ({
  id: `bus-${operator}`, name: `Bus of ${operator}`, type: 'vip', registrationNumber: 'LT 1',
  manufacturer: null, model: null, capacity: 40, totalSeats: 40, bookableSeats: 40,
  bookableByClass: { standard: 40 }, amenities: [], images: [], status: 'active', statusReason: null,
});
const route = {
  id: 'r1', operatorId: 'op1', operator: null, name: 'Coast road',
  origin: { city: 'Douala', station: null }, destination: { city: 'Kribi', station: null }, stops: [],
  distanceKm: 170, estimatedDurationMinutes: 180, status: 'active',
};
const trip = {
  id: TRIP, operatorId: 'op2', routeName: 'Coast road', serviceDate: tripView.serviceDate,
  departureAt: tripView.departureAt, expectedDepartureAt: tripView.departureAt, status: 'scheduled',
  delayMinutes: 0, statusReason: null, fares: { standard: 5000 }, bookableSeats: 40, bookedSeats: 1,
  bookingEnabled: true, bus: { id: 'b1', name: 'Swift', registrationNumber: 'LT 1', type: 'vip' },
};
const station = (id: string, operatorId: string | null) => ({
  id, name: `Station ${id}`, code: id, type: 'agency', city: 'Douala', operatorId, status: 'active',
});

type Answer = ReturnType<NonNullable<NonNullable<Parameters<typeof startBackend>[0]>['override']>>;

function admin(rest: (at: string, call: Call) => Answer = () => undefined) {
  const user = { ...passenger, id: 'boss', role: 'admin' };
  return startBackend({
    override: (call) => {
      const at = `${call.method} ${call.url}`;
      const own = rest(at, call);
      if (own) return own;
      const { operator } = call.params;
      switch (at) {
        case 'post /auth/refresh-token': return { data: { accessToken: 'token', user } };
        case 'get /auth/me': return { data: user };
        case 'get /operators': return {
          data: ['op1', 'op2'].map((id) => ({ id, name: `Company ${id}`, status: 'approved' })),
        };
        case 'get /buses': return { data: [bus(operator)] };
        case 'get /routes/managed': return { data: [route] };
        case 'get /schedules': case 'get /agents': case 'get /stations': return { data: [] };
        case 'get /stations/managed': return {
          data: operator ? [station('S1', 'op1')] : [station('S1', 'op1'), station('Shared', null)],
        };
        case 'get /trips/managed': return { data: [trip] };
        case `get /trips/${TRIP}`: return { data: trip };
        default: return undefined;
      }
    },
  });
}

async function choose(user: ReturnType<typeof openApp>['user'], id: string) {
  const select = await screen.findByLabelText(t('trip.agency'), {}, SLOW);
  await within(select).findByRole('option', { name: `Company ${id}` });
  await user.selectOptions(select, id);
}

test('buses wait for a company, and a new one is added to it', async () => {
  const { find } = admin((at) => (at === 'post /buses' ? { status: 201, data: bus('op1') } : undefined));
  const { user } = openApp('/admin/fleet');
  expect(await screen.findByText(t('adminTransport.chooseFirst'), {}, SLOW)).toBeInTheDocument();
  expect(find('get', '/buses')).toHaveLength(0);

  await choose(user, 'op2');
  expect(await screen.findByText('Bus of op2')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: t('agency.addBus') }));
  expect(screen.getByRole('button', { name: t('agency.save') })).toBeInTheDocument();
  // A form that is open for one company must not be saved to the next.
  await choose(user, 'op1');
  expect(await screen.findByText('Bus of op1')).toBeInTheDocument();
  expect(screen.queryByText('Bus of op2')).toBeNull();
  expect(screen.queryByRole('button', { name: t('agency.save') })).toBeNull();

  await user.click(screen.getByRole('button', { name: t('agency.addBus') }));
  await user.type(screen.getByLabelText(t('busAdmin.name')), 'Swift');
  await user.type(screen.getByLabelText(t('agency.plate')), 'LT 123 AB');
  await user.click(screen.getByRole('button', { name: t('agency.save') }));
  await waitFor(() => expect(find('post', '/buses')[0]?.body)
    .toMatchObject({ operatorId: 'op1', name: 'Swift' }));
});

test('the company stays chosen in the links to the other pages', async () => {
  const { find } = admin();
  const { user } = openApp('/admin/schedules?company=op2');
  expect(await screen.findByText(t('agency.noSchedules'), {}, SLOW)).toBeInTheDocument();
  for (const url of ['/schedules', '/routes/managed', '/buses']) {
    expect(find('get', url)[0]!.params.operator).toBe('op2');
  }
  await user.click(within(screen.getByRole('navigation')).getByRole('link', { name: t('agents.title') }));
  expect(await screen.findByText(t('agents.none'), {}, SLOW)).toBeInTheDocument();
  expect(where()).toBe('/admin/agents?company=op2');
  expect(find('get', '/agents')[0]!.params.operator).toBe('op2');
});

test('stations without a company are the shared ones', async () => {
  const { find } = admin((at) => (at === 'post /stations'
    ? { status: 201, data: station('New', null) } : undefined));
  const { user } = openApp('/admin/stations');
  expect(await screen.findByText('Station Shared', {}, SLOW)).toBeInTheDocument();
  expect(screen.queryByText('Station S1')).toBeNull();
  await user.click(screen.getByRole('button', { name: t('stations.add') }));
  await user.type(screen.getByLabelText(t('stations.name')), 'New');
  await user.type(screen.getByLabelText(t('stations.code'), { exact: false }), 'NEW-1');
  await user.type(screen.getByLabelText(t('apply.city')), 'Douala');
  await user.click(screen.getByRole('button', { name: t('agency.save') }));
  await waitFor(() => expect(find('post', '/stations')).toHaveLength(1));
  expect(find('post', '/stations')[0]!.body).not.toHaveProperty('operatorId');

  await choose(user, 'op1');
  expect(await screen.findByText('Station S1')).toBeInTheDocument();
});

test('trips of every company show whose they are, and adding one needs a company', async () => {
  const { find } = admin();
  const { user } = openApp('/admin/trips?date=2026-12-30');
  expect(await screen.findByText(/^Company op2 · /, {}, SLOW)).toBeInTheDocument();
  expect(find('get', '/trips/managed')[0]!.params).not.toHaveProperty('operator');
  expect(screen.queryByRole('button', { name: t('tripAdmin.add') })).toBeNull();
  await choose(user, 'op2');
  expect(await screen.findByRole('button', { name: t('tripAdmin.add') })).toBeInTheDocument();
  expect(where()).toBe('/admin/trips?date=2026-12-30&company=op2');
  await waitFor(() => expect(find('get', '/trips/managed').at(-1)!.params)
    .toMatchObject({ date: '2026-12-30', operator: 'op2' }));

  await user.click(await screen.findByRole('link', { name: /Coast road/ }));
  expect(await screen.findByText(/^Company op2 · Swift/, {}, SLOW)).toBeInTheDocument();
  expect(where()).toBe(`/admin/trips/${TRIP}`);
  // The buses to change to are the company's, bookings open in the admin pages, and there is no counter.
  await waitFor(() => expect(find('get', '/buses')[0]?.params.operator).toBe('op2'));
  expect(screen.getByRole('link', { name: 'BK-TEST1' })).toHaveAttribute('href', '/admin/bookings/BK-TEST1');
  expect(screen.queryByRole('link', { name: t('agency.newBooking') })).toBeNull();
});
