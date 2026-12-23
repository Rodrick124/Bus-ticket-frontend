// @vitest-environment jsdom
// Finding a bus: the search form, and the results with their filters, order and pages.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { api } from '../src/api/index.js';
import { readSearch } from '../src/domain/search.ts';
import { addDays, localDate } from '../src/domain/time.ts';
import type { Trip } from '../src/types/domain.ts';
import {
  offline, openApp, resetApp, searchPath, setWide, SLOW, t, where,
} from './helpers/app.tsx';

beforeEach(resetApp);

const count = (number: number) => t('count.trips', { count: number });
const cards = () => [...new Set([...document.querySelectorAll('main a[href*="/seats?"]')]
  .map((link) => link.closest('li')!))];
async function openResults(path = searchPath()) {
  const trips = await api.searchTrips!(
    readSearch(new URLSearchParams(path.split('?')[1])),
  ) as Trip[];
  const app = openApp(path);
  await screen.findByText(count(trips.length), {}, SLOW);
  return { ...app, trips };
}

test('the form refuses the same city twice and a day in the past', async () => {
  const { user } = openApp(`/trips?from=douala&to=douala&date=${addDays(localDate(), -1)}`);
  const form = await screen.findByRole('form', { name: t('search.form') }, SLOW);
  await user.click(within(form).getByRole('button', { name: t('search.submit') }));
  expect(within(form).getByText(t('validation.sameCity'))).toBeInTheDocument();
  expect(within(form).getByLabelText(t('search.date'))).toBeInvalid();
  expect(where()).toContain('to=douala');
});

test('the form keeps between 1 and 9 passengers', async () => {
  const { user } = openApp('/');
  const form = await screen.findByRole('form', { name: t('search.form') }, SLOW);
  const fewer = within(form).getByRole('button', { name: t('search.removePassenger') });
  const more = within(form).getByRole('button', { name: t('search.addPassenger') });
  expect(fewer).toBeDisabled();
  for (let index = 1; index < 9; index += 1) await user.click(more);
  expect(more).toBeDisabled();
  await user.click(within(form).getByRole('button', { name: t('search.submit') }));
  await waitFor(() => expect(where()).toMatch(/^\/trips\?.*passengers=9/));
});

test('without the list of cities, the form offers to try again', async () => {
  vi.spyOn(api, 'listLocations').mockImplementation(offline);
  const { user } = openApp('/');
  expect(await screen.findByText(t('search.citiesFailed'))).toBeInTheDocument();
  vi.mocked(api.listLocations!).mockRestore();
  await user.click(screen.getByRole('button', { name: t('common.tryAgain') }));
  expect(await screen.findByRole('form', { name: t('search.form') }, SLOW)).toBeInTheDocument();
});

test('typing in the city box before the cities load replaces the city that then appears', async () => {
  const { user } = openApp('/');
  const from = await screen.findByRole<HTMLInputElement>('combobox', { name: t('trip.from') }, SLOW);
  await user.click(from);
  expect(from).toHaveValue('');
  await waitFor(() => expect(from).toHaveValue('Douala'), SLOW);
  await user.keyboard('bafous');
  expect(from).toHaveValue('bafous');
  expect(within(screen.getByRole('listbox', { name: t('trip.from') }))
    .getByRole('option', { name: 'Bafoussam' })).toBeInTheDocument();
});

test('a filter narrows the list, is kept in the address, and can be reset', async () => {
  const { user, trips } = await openResults();
  const vip = trips.filter((trip) => trip.travelClass === 'vip').length;
  expect(vip).toBeGreaterThan(0);
  expect(vip).toBeLessThan(trips.length);
  await user.click(screen.getByRole('checkbox', { name: t('tripClass.vip') }));
  expect(screen.getByText(count(vip))).toBeInTheDocument();
  expect(where()).toContain('travelClass=vip');
  await user.click(screen.getByRole('button', { name: t('trips.resetFilters') }));
  expect(screen.getByText(count(trips.length))).toBeInTheDocument();
  expect(where()).not.toContain('travelClass');
});

test('filters in the address are applied when the page opens', async () => {
  const { trips, unmount } = await openResults();
  const vip = trips.filter((trip) => trip.travelClass === 'vip').length;
  unmount();
  openApp(`${searchPath()}&travelClass=vip`);
  expect(await screen.findByText(count(vip), {}, SLOW)).toBeInTheDocument();
  expect(screen.getByRole('checkbox', { name: t('tripClass.vip') })).toBeChecked();
});

test('sorting by price puts the cheapest first, and pages show five at a time', async () => {
  const { user, trips } = await openResults();
  await user.selectOptions(screen.getByLabelText(t('trips.sortBy')), 'price');
  const cheapest = Math.min(...trips.map((trip) => trip.seatPrice));
  expect(cards()[0]!.textContent!.replace(/\D+/g, ' ')).toContain(
    String(cheapest).replace(/(\d)(?=(\d{3})+$)/g, '$1 '),
  );
  expect(cards()).toHaveLength(Math.min(5, trips.length));
});

test('on a small screen the filters are folded away', async () => {
  setWide(false);
  await openResults();
  const box = screen.getByRole('checkbox', { name: t('tripClass.vip'), hidden: true });
  expect(box.closest('details')).not.toHaveAttribute('open');
});

test('no trips on a day leads to the next day', async () => {
  vi.spyOn(api, 'searchTrips').mockResolvedValue([]);
  openApp(searchPath());
  expect(await screen.findByRole('heading', { name: t('trips.noneTitle') })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: t('trips.seeNextDay') }))
    .toHaveAttribute('href', expect.stringContaining(`date=${addDays(localDate(), 4)}`));
});

test('results that fail to load can be tried again', async () => {
  vi.spyOn(api, 'searchTrips').mockImplementationOnce(offline);
  const { user } = openApp(searchPath());
  expect(await screen.findByRole('alert')).toHaveTextContent(t('trips.failed'));
  await user.click(screen.getByRole('button', { name: t('common.tryAgain') }));
  await waitFor(() => expect(cards().length).toBeGreaterThan(0), SLOW);
});
