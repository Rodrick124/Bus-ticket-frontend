// @vitest-environment jsdom
// A site whose backend takes no online payment: passengers pay cash at the counter.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { setAccessToken } from '../src/services/api.ts';
import {
  formatMoney, openApp, resetApp, SLOW, t, where,
} from './helpers/app.tsx';
import { startBackend, TRIP } from './helpers/backend.ts';

// Before config.ts loads, which decides once. Nothing is said about payment methods.
vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:5000/api/v1');
  vi.stubEnv('VITE_PAYMENT_METHODS', undefined);
  vi.stubEnv('VITE_SUPPORT_EMAIL', 'help@example.com');
  vi.stubEnv('VITE_LEGAL_APPROVED', '');
  vi.stubEnv('DEV', false);
});

const stations = [
  { id: 's1', name: 'Akwa', type: 'agency', city: 'Douala', address: 'Rue Joffre', phone: '+237699000001' },
  { id: 's2', name: 'Roadside', type: 'stop', city: 'Douala' },
  { id: 's3', name: 'Mvan', type: 'agency', city: 'Yaoundé', address: 'Mvan', phone: null },
];
const withStations = (items: unknown[]) => startBackend({
  override: ({ method, url }) => (method === 'get' && url === '/stations'
    ? { data: items } : undefined),
});
/** Words that would send a passenger to an online payment. */
const online = /pay online|pay now|mobile money|orange money|\bcard\b/i;

beforeEach(() => {
  resetApp();
  setAccessToken(null);
});

test('reserving goes straight to paying at the counter, with where, until when and how much', async () => {
  const { find } = withStations(stations);
  const { user } = openApp(`/trips/${TRIP}/seats?from=douala&to=yaounde&passengers=1`);
  await user.click(await screen.findByRole('button', { name: /^Seat 1A/ }, SLOW));
  await user.click(screen.getByRole('button', { name: t('seats.continue') }));
  await screen.findByLabelText(t('checkout.name'), {}, SLOW);
  expect(screen.queryByRole('radio')).toBeNull();
  expect(document.body.textContent).not.toMatch(online);
  await user.click(screen.getByRole('button', { name: t('checkout.reserve', { count: 1 }) }));

  const places = within(await screen.findByRole('region', { name: t('booking.whereToPay') }, SLOW));
  expect(await places.findByText('Akwa', {}, SLOW)).toBeInTheDocument();
  expect(places.getByText('Rue Joffre, Douala')).toBeInTheDocument();
  expect(places.getByRole('link', { name: /Akwa/ })).toHaveAttribute('href', 'tel:+237699000001');
  expect(places.getByText(formatMoney(8000))).toBeInTheDocument();
  expect(places.getByText('BK-TEST1')).toBeInTheDocument();
  expect(places.getByText(t('booking.payBefore'))).toBeInTheDocument();
  // Not a counter, and not the city the trip leaves from.
  expect(places.queryByText('Roadside')).toBeNull();
  expect(places.queryByText('Mvan')).toBeNull();
  expect(find('get', '/stations').at(-1)!.params).toMatchObject({ operator: 'op1' });
  expect(document.body.textContent).not.toMatch(online);
  expect(screen.queryByRole('link', { name: t('booking.payNow') })).toBeNull();
});

test('a company without published agencies still says where to pay', async () => {
  withStations([]);
  openApp('/bookings/BK-TEST1');
  expect(await screen.findByText(/has not published the address/, {}, SLOW)).toBeInTheDocument();
});

test('the payment page and the public pages offer no online payment', async () => {
  withStations(stations);
  const pay = openApp('/bookings/BK-TEST1/pay');
  // It goes to the booking, which says where to pay.
  expect(await screen.findByRole('region', { name: t('booking.whereToPay') }, SLOW)).toBeInTheDocument();
  expect(where()).toBe('/bookings/BK-TEST1');
  pay.unmount();
  for (const [page, text] of [['/', 'home.introCash'], ['/help', 'help.payAnswerCash']] as const) {
    const { unmount } = openApp(page);
    expect(await screen.findByText(t(text), {}, SLOW)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(online);
    unmount();
  }
});

test('a problem report names the page, but not the codes in its address', async () => {
  withStations(stations);
  openApp('/help?token=secret-code');
  const [link] = await screen.findAllByRole('link', { name: t('common.reportProblem') }, SLOW);
  const address = decodeURIComponent(link!.getAttribute('href')!);
  expect(address).toMatch(/^mailto:help@example\.com\?subject=/);
  expect(address).toContain('/help');
  expect(address).not.toContain('secret-code');
});

test('a published site does not show the legal drafts', async () => {
  withStations(stations);
  openApp('/privacy');
  expect(await screen.findByText(t('legal.pending'), {}, SLOW)).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole('heading', { level: 2 })).toBeNull());
});
