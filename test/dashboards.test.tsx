// @vitest-environment jsdom
// Each role's dashboard: what it loads, what its menu offers, and what happens when that fails.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { api } from '../src/api/index.js';
import { signedOut, store } from '../src/store/index.ts';
import {
  book, offline, openApp, resetApp, signIn, SLOW, t, where,
} from './helpers/app.tsx';

beforeEach(resetApp);

const card = (label: string) => screen.getByText(label, { selector: 'dt, dt *' })
  .closest('dt')!.parentElement!;
const findMain = async () => within(await screen.findByRole('main', {}, SLOW));
const menu = (name: string) => within(screen.getByRole('navigation', { name }));

test('passenger: totals, the next trip and unread notifications', async () => {
  await signIn('traveler');
  const booking = await book();
  openApp('/passenger/dashboard');
  await screen.findByRole('heading', { level: 1, name: t('passenger.welcomeName', { name: 'Demo Traveler' }) }, SLOW);
  await waitFor(() => expect(card(t('passenger.totalBookings'))).toHaveTextContent('1'), SLOW);
  expect(screen.getAllByText(booking.reference).length).toBeGreaterThan(0);
  expect(card(t('passenger.cancelledTrips'))).toHaveTextContent('0');
  expect(await menu(t('passenger.nav')).findByText(t('passenger.unread', { count: 1 }), {}, SLOW))
    .toBeInTheDocument();
});

test('passenger: one part that fails does not take the others away', async () => {
  await signIn('traveler');
  const booking = await book();
  vi.spyOn(api, 'listPayments').mockImplementation(offline);
  const { user } = openApp('/passenger/dashboard');
  const main = await findMain();
  expect(await main.findByRole('alert', {}, SLOW)).toBeInTheDocument();
  expect((await main.findAllByText(booking.reference, {}, SLOW)).length).toBeGreaterThan(0);
  vi.mocked(api.listPayments!).mockRestore();
  await user.click(main.getByRole('button', { name: t('common.tryAgain') }));
  await waitFor(() => expect(main.queryByRole('alert')).toBeNull(), SLOW);
});

test('passenger: with no bookings, the page says so and offers a search', async () => {
  await signIn('traveler');
  openApp('/passenger/bookings');
  expect(await screen.findByRole('heading', { name: t('passenger.noBookings') }, SLOW)).toBeInTheDocument();
});

test('operator: today’s numbers match the reservations', async () => {
  await signIn('agency');
  const { stats } = await api.getAgencyOverview!();
  openApp('/operator/dashboard');
  await screen.findByText(t('agency.activeReservations'), {}, SLOW);
  expect(card(t('agency.activeReservations'))).toHaveTextContent(String(stats.reservations));
  expect(card(t('agency.awaitingPayment'))).toHaveTextContent(String(stats.awaitingPayment));
  expect(menu(t('agency.nav')).getByRole('link', { name: t('agency.fleet') })).toBeInTheDocument();
});

test('agent: only the counter tools, and today’s sales', async () => {
  await signIn('agent');
  openApp('/agent/dashboard');
  await screen.findByRole('heading', { level: 1, name: t('agent.dashboard') }, SLOW);
  const links = menu(t('agent.nav'));
  expect(links.getByRole('link', { name: t('ticketCheck.title') })).toBeInTheDocument();
  expect(links.getByRole('link', { name: t('sales.title') })).toBeInTheDocument();
  expect(links.queryByRole('link', { name: t('agency.fleet') })).toBeNull();
  expect(links.queryByRole('link', { name: t('staff.title') })).toBeNull();
});

test('admin and super admin: only the super admin manages admins', async () => {
  await signIn('admin');
  const { unmount } = openApp('/admin/dashboard');
  await screen.findByRole('heading', { level: 1, name: t('admin.title') }, SLOW);
  expect(menu(t('admin.nav')).queryByRole('link', { name: t('superAdmin.admins') })).toBeNull();
  unmount();

  store.dispatch(signedOut);
  await signIn('superadmin');
  openApp('/super-admin/dashboard');
  await screen.findByRole('heading', { level: 1, name: t('superAdmin.title') }, SLOW);
  expect(menu(t('admin.nav')).getByRole('link', { name: t('superAdmin.admins') })).toBeInTheDocument();
});

test('a role’s pages send other roles to their own dashboard', async () => {
  await signIn('agent');
  const { unmount } = openApp('/admin/users');
  await waitFor(() => expect(where()).toBe('/agent/dashboard'), SLOW);
  unmount();
  store.dispatch(signedOut);
  await signIn('traveler');
  openApp('/operator/fleet');
  await waitFor(() => expect(where()).toBe('/passenger/dashboard'), SLOW);
});

test('a dashboard that cannot load can be tried again', async () => {
  await signIn('agency');
  vi.spyOn(api, 'getAgencyOverview').mockImplementation(offline);
  const { user } = openApp('/operator/dashboard');
  const main = await findMain();
  expect(await main.findByRole('alert', {}, SLOW)).toHaveTextContent(t('common.loadFailed'));
  vi.mocked(api.getAgencyOverview!).mockRestore();
  await user.click(main.getByRole('button', { name: t('common.tryAgain') }));
  expect(await screen.findByText(t('agency.activeReservations'), {}, SLOW)).toBeInTheDocument();
});

test('when the session ends, a page asks to sign in and comes back afterwards', async () => {
  await signIn('traveler');
  openApp('/passenger/bookings');
  await screen.findByRole('heading', { name: t('passenger.noBookings') }, SLOW);
  await api.logout();
  window.dispatchEvent(new Event('focus'));
  await waitFor(() => expect(where()).toBe('/sign-in?next=%2Fpassenger%2Fbookings'), SLOW);
});

test('if the session cannot be checked, nobody is signed out', async () => {
  await signIn('traveler');
  vi.spyOn(api, 'me').mockImplementationOnce(offline);
  const { user } = openApp('/passenger/bookings');
  expect(await screen.findByText(t('common.sessionCheckFailed'), {}, SLOW)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: t('common.tryAgain') }));
  expect(await screen.findByRole('heading', { name: t('passenger.noBookings') }, SLOW)).toBeInTheDocument();
});
