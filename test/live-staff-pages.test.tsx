// @vitest-environment jsdom
// The staff pages that work with a backend, opened in the real app.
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
  expect(screen.queryByText(t('common.samplesNotice'))).toBeNull();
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
