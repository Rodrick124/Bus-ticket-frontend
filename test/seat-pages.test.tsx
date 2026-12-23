// @vitest-environment jsdom
// Choosing seats, and the checkout form.
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ApiError } from '../src/api/error.ts';
import { api } from '../src/api/index.js';
import {
  DB_KEY, formatMoney, offline, openApp, resetApp, sampleTrip, setWide, signIn, SLOW, t, where,
} from './helpers/app.tsx';

beforeEach(resetApp);
afterEach(() => { vi.useRealTimers(); });

const seat = (id: string) => document.querySelector<HTMLButtonElement>(`button[data-seat="${id}"]`)!;
const next = () => screen.getByRole('button', { name: t('seats.continue') });

async function openSeats(passengers = 1) {
  const { trip, free } = await sampleTrip();
  const app = openApp(`/trips/${trip.id}/seats?passengers=${passengers}`);
  await screen.findByRole('group', { name: t('seats.plan') }, SLOW);
  return { ...app, trip, free };
}

test('as many seats as passengers can be chosen, and no more', async () => {
  const { user, free } = await openSeats(2);
  const [a, b, c] = free as [string, string, string];
  expect(next()).toBeDisabled();
  await user.click(seat(a));
  expect(seat(a)).toHaveAttribute('aria-pressed', 'true');
  expect(next()).toBeDisabled();
  await user.click(seat(b));
  expect(next()).toBeEnabled();
  await user.click(seat(c));
  expect(seat(c)).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByText(t('seats.tooMany', { count: 2, id: c }))).toBeInTheDocument();
  await user.click(seat(a));
  expect(next()).toBeDisabled();
  expect(where()).toContain(`seats=${b}`);
});

test('a taken seat says so and cannot be chosen', async () => {
  const { user, trip } = await openSeats();
  const taken = trip.seats!.find((item) => item.status === 'taken')!;
  expect(seat(taken.id)).toHaveAttribute('aria-disabled', 'true');
  expect(seat(taken.id)).toHaveAccessibleName(expect.stringContaining(t('seats.taken')));
  await user.click(seat(taken.id));
  expect(next()).toBeDisabled();
});

test('the plan works with the keyboard: one stop, then the arrow keys', async () => {
  setWide(false); // The front of the bus is at the top.
  const { user, free } = await openSeats();
  const stops = [...document.querySelectorAll<HTMLElement>('button[data-seat]')]
    .filter((item) => item.tabIndex === 0);
  expect(stops).toHaveLength(1);
  act(() => stops[0]!.focus());
  await user.keyboard('{ArrowDown}');
  const reached = document.activeElement as HTMLElement;
  expect(reached.dataset.seat).toBeDefined();
  expect(reached).not.toBe(stops[0]);
  act(() => seat(free[0]!).focus());
  await user.keyboard(' ');
  expect(seat(free[0]!)).toHaveAttribute('aria-pressed', 'true');
});

test('a seat someone else takes first is named, and another must be chosen', async () => {
  const { user, trip, free } = await openSeats();
  await user.click(seat(free[0]!));
  await api.holdSeats!({ tripId: trip.id, seats: [free[0]] });
  await user.click(next());
  expect(await screen.findByText(t('seats.chooseAnother'), {}, SLOW)).toBeInTheDocument();
  expect(where()).toContain('/seats');
  expect(next()).toBeDisabled();
});

test('when the seats cannot be held, the choice stays', async () => {
  vi.spyOn(api, 'holdSeats').mockImplementation(offline);
  const { user, free } = await openSeats();
  await user.click(seat(free[0]!));
  await user.click(next());
  expect(await screen.findByText(t('seats.holdFailed'))).toBeInTheDocument();
  expect(seat(free[0]!)).toHaveAttribute('aria-pressed', 'true');
  expect(next()).toBeEnabled();
});

async function openCheckout(count = 1) {
  await signIn('traveler');
  const { trip, free } = await sampleTrip();
  const seats = free.slice(0, count);
  const hold = await api.holdSeats!({ tripId: trip.id, seats });
  const app = openApp(`/trips/${trip.id}/checkout?passengers=${count}&seats=${seats.join(',')}&hold=${hold.holdId}`);
  await screen.findByLabelText(t('checkout.name'), {}, SLOW);
  return { ...app, trip, seats, hold };
}

test('checkout names every missing detail, one name for each passenger', async () => {
  const create = vi.spyOn(api, 'createBooking');
  const { user, seats } = await openCheckout(2);
  const name = screen.getByLabelText(t('checkout.name'));
  await user.clear(name);
  await user.clear(screen.getByLabelText(t('checkout.phone')));
  await user.click(screen.getByRole('button', { name: t('checkout.reserve', { count: 2 }) }));
  expect(name).toHaveFocus();
  expect(name).toBeInvalid();
  expect(screen.getByLabelText(t('checkout.phone'))).toBeInvalid();
  const second = screen.getByLabelText(t('checkout.passengerSeat', { seat: seats[1] }));
  expect(second).toHaveAccessibleDescription(t('validation.passengerName'));
  // The first seat is the lead passenger's, until they say they don't travel.
  expect(screen.queryByLabelText(t('checkout.passengerSeat', { seat: seats[0] }))).toBeNull();
  await user.click(screen.getByRole('checkbox'));
  expect(screen.getByLabelText(t('checkout.passengerSeat', { seat: seats[0] }))).toBeInTheDocument();
  expect(create).not.toHaveBeenCalled();
});

test('a complete form makes the booking, with a name for each seat', async () => {
  const create = vi.spyOn(api, 'createBooking');
  const { user, seats, hold } = await openCheckout(2);
  await user.type(screen.getByLabelText(t('checkout.passengerSeat', { seat: seats[1] })), 'Ben Test');
  await user.click(screen.getByRole('button', { name: t('checkout.reserve', { count: 2 }) }));
  await waitFor(() => expect(where()).toMatch(/^\/bookings\/TH-/), SLOW);
  expect(create.mock.calls[0]![0]).toMatchObject({
    seats, holdId: hold.holdId, paymentChoice: 'agency',
    passengers: [{ seat: seats[0], name: 'Demo Traveler' }, { seat: seats[1], name: 'Ben Test' }],
  });
  expect(await screen.findByText(t('booking.reserved', { count: 2 }), {}, SLOW)).toBeInTheDocument();
});

test('paying by phone asks for the payer’s number; a card does not', async () => {
  const { user } = await openCheckout();
  await user.click(screen.getByRole('radio', { name: new RegExp(`^${t('checkout.payNow')}`) }));
  const phone = screen.getByLabelText(t('checkout.payPhone'));
  await user.clear(phone);
  await user.click(screen.getByRole('button', { name: /^Reserve and pay/ }));
  expect(phone).toBeInvalid();
  await user.click(screen.getByRole('radio', { name: t('paymentMethod.card') }));
  expect(screen.queryByLabelText(t('checkout.payPhone'))).toBeNull();
});

test('a new price must be accepted before the booking is made', async () => {
  vi.spyOn(api, 'createBooking').mockRejectedValueOnce(
    new ApiError('PRICE_CHANGED', 'No', { seatPrice: 9000, feeRate: 0 }),
  );
  const { user } = await openCheckout();
  await user.click(screen.getByRole('button', { name: t('checkout.reserve', { count: 1 }) }));
  const total = formatMoney(9000);
  expect(await screen.findByRole('button', { name: t('checkout.acceptPrice', { total }) }, SLOW))
    .toBeEnabled();
});

test('when the hold runs out, the passenger goes back to the seats', async () => {
  const { hold } = await openCheckout();
  expect(screen.getByRole('timer')).toBeInTheDocument();
  const db = JSON.parse(localStorage.getItem(DB_KEY)!);
  db.holds = [];
  localStorage.setItem(DB_KEY, JSON.stringify(db));
  vi.spyOn(Date, 'now').mockReturnValue(new Date(hold.expiresAt).getTime() + 1000);
  const RealDate = Date;
  vi.stubGlobal('Date', class extends RealDate {
    constructor(...args: unknown[]) {
      super(...(args.length ? args : [new RealDate(hold.expiresAt).getTime() + 1000]) as [number]);
    }
  });
  await waitFor(() => expect(where()).toMatch(/\/seats\?/), SLOW);
  expect(where()).not.toContain('hold=');
  vi.unstubAllGlobals();
});

test('checkout without seats leads to the seat plan', async () => {
  const { trip } = await sampleTrip();
  openApp(`/trips/${trip.id}/checkout?passengers=1`);
  const main = await screen.findByRole('main');
  expect(await within(main).findByRole('link', { name: t('seat.choose', { count: 1 }) }, SLOW))
    .toHaveAttribute('href', `/trips/${trip.id}/seats?passengers=1`);
});
