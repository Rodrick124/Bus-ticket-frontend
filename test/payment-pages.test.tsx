// @vitest-environment jsdom
// Paying online, and what the booking page shows before and after.
import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { api } from '../src/api/index.js';
import { realtime } from '../src/services/realtime.ts';
import type { PaymentMethod } from '../src/types/domain.ts';
import {
  book, DB_KEY, formatMoney, offline, openApp, resetApp, signIn, SLOW, t, where,
} from './helpers/app.tsx';

beforeEach(async () => {
  resetApp();
  await signIn('traveler');
});

const status = (name: string) =>
  screen.findByRole('heading', { name: t(`paymentStatus.${name}`) }, SLOW);

async function openPending(method: PaymentMethod = 'mtn') {
  const booking = await book();
  const payment = await api.startPayment!(booking.reference, { method, phone: '677123456' });
  const app = openApp(`/bookings/${booking.reference}/pay?payment=${payment.id}`);
  await status('pending');
  return { ...app, booking, payment };
}

test('a mobile money payment needs a phone number', async () => {
  const start = vi.spyOn(api, 'startPayment');
  const { reference, total } = await book();
  const { user } = openApp(`/bookings/${reference}/pay`);
  const phone = await screen.findByLabelText(t('checkout.payPhone'), {}, SLOW);
  expect(phone).toHaveValue('677123456');
  await user.clear(phone);
  await user.click(screen.getByRole('button', { name: t('pay.submit', { total: formatMoney(total) }) }));
  expect(phone).toHaveFocus();
  expect(phone).toBeInvalid();
  expect(start).not.toHaveBeenCalled();
});

test('a payment that cannot start is explained and can be sent again', async () => {
  vi.spyOn(api, 'startPayment').mockImplementationOnce(offline);
  const { reference } = await book();
  const { user } = openApp(`/bookings/${reference}/pay`);
  const pay = await screen.findByRole('button', { name: /^Pay / }, SLOW);
  await user.click(pay);
  expect(await screen.findByRole('alert')).toHaveTextContent(t('pay.startFailed'));
  await user.click(screen.getByRole('button', { name: /^Pay / }));
  await status('pending');
  expect(where()).toContain('payment=');
});

test('while it waits, the page says what to do; approval leads to the ticket', async () => {
  const { user, booking, payment } = await openPending();
  expect(screen.getByText(t('pay.pendingPhone', { method: t('paymentMethod.mtn') }))).toBeInTheDocument();
  await api.previewSettlePayment!(payment.id, 'successful');
  // A live update makes the page ask at once, instead of at the next check.
  act(() => realtime.emit({ type: 'changed' }));
  await status('successful');
  await user.click(screen.getByRole('link', { name: t('pay.viewTicket') }));
  expect(await screen.findByRole('heading', { level: 1, name: t('booking.paidTitle') }, SLOW))
    .toBeInTheDocument();
  expect(where()).toBe(`/bookings/${booking.reference}`);
});

test('the page also finds out by itself, by asking every few seconds', async () => {
  const { payment } = await openPending('card');
  await api.previewSettlePayment!(payment.id, 'failed');
  await status('failed');
  expect(screen.getByText(t('pay.failedText'))).toBeInTheDocument();
  expect(screen.getByRole('button', { name: t('pay.tryAgain') })).toBeEnabled();
  // The seats are still theirs, to pay for at the agency.
  expect(screen.getByText(t('pay.agencyStill'))).toBeInTheDocument();
});

test('a waiting payment can be cancelled, and tried again', async () => {
  const { user } = await openPending();
  await user.click(screen.getByRole('button', { name: t('pay.cancel') }));
  await status('cancelled');
  await user.click(screen.getByRole('button', { name: t('pay.tryAgain') }));
  expect(await screen.findByRole('button', { name: /^Pay / }, SLOW)).toBeEnabled();
});

test('a booking that is paid cannot be paid twice', async () => {
  const { payment, booking, unmount } = await openPending();
  await api.previewSettlePayment!(payment.id, 'successful');
  unmount();
  openApp(`/bookings/${booking.reference}/pay`);
  expect(await screen.findByText(t('pay.alreadyPaid'), {}, SLOW)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Pay / })).toBeNull();
});

/** Changes the traveler's only booking, as the server would. */
function change(changes: object) {
  const db = JSON.parse(localStorage.getItem(DB_KEY)!);
  Object.assign(db.bookings.at(-1), changes);
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}
const qr = () => screen.queryByRole('img', { name: /TH-/ })
  ?? document.querySelector('main .trip-pass-stub svg title');

test('an unpaid booking is a reservation with an amount due, not a ticket', async () => {
  const { reference, total } = await book(2);
  openApp(`/bookings/${reference}`);
  expect(await screen.findByRole('heading', { level: 1, name: t('booking.dueTitle') }, SLOW))
    .toBeInTheDocument();
  const pass = screen.getByRole('region', { name: t('trip.summary') });
  expect(within(pass).getByText(reference)).toBeInTheDocument();
  expect(within(pass).getByText(formatMoney(total))).toBeInTheDocument();
  expect(within(pass).getByText(/Ama Test, .*Ben Test/)).toBeInTheDocument();
  expect(screen.queryByText(t('ticket.reference'))).toBeNull();
  expect(screen.getByRole('link', { name: t('booking.payNow') })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: t('booking.downloadPdf') })).toBeInTheDocument();
});

test('a paid booking is a ticket with a QR code to show, download and print', async () => {
  const { reference } = await book();
  change({ status: 'paid', paidAt: new Date().toISOString() });
  openApp(`/bookings/${reference}`);
  expect(await screen.findByText(t('ticket.reference'), {}, SLOW)).toBeInTheDocument();
  expect(screen.getByText(t('ticket.show'))).toBeInTheDocument();
  expect(qr()).not.toBeNull();
  expect(screen.getByRole('button', { name: t('ticket.download') })).toBeEnabled();
  expect(screen.getByRole('button', { name: t('booking.print') })).toBeEnabled();
  expect(screen.queryByRole('link', { name: t('booking.payNow') })).toBeNull();
});

test('a cancelled booking has no QR code and nothing to pay', async () => {
  const { reference } = await book();
  const { user } = openApp(`/bookings/${reference}`);
  await user.click(await screen.findByRole('button', { name: t('booking.cancel') }, SLOW));
  const dialog = screen.getByRole('dialog', { name: t('booking.cancelTitle') });
  await user.click(within(dialog).getByRole('button', { name: t('booking.cancel') }));
  expect(await screen.findByRole('heading', { level: 1, name: t('booking.cancelledTitle') }, SLOW))
    .toBeInTheDocument();
  expect(screen.getByText(t('booking.inactive'))).toBeInTheDocument();
  expect(qr()).toBeNull();
  expect(screen.queryByRole('link', { name: t('booking.payNow') })).toBeNull();
});

test('someone else’s or an unknown booking leads back to the search', async () => {
  openApp('/bookings/TH-NOPE22');
  expect(await screen.findByText(t('apiError.BOOKING_NOT_FOUND'), {}, SLOW)).toBeInTheDocument();
  expect(within(screen.getByRole('main')).getByRole('link', { name: t('common.searchTrip') }))
    .toHaveAttribute('href', '/');
  await waitFor(() => expect(document.title).toContain('TH-NOPE22'));
});
