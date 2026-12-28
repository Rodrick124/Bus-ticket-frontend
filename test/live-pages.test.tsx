// @vitest-environment jsdom
// The way from seats to ticket with a backend: signing in first, holding, booking and paying.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { setAccessToken } from '../src/services/api.ts';
import { openApp, resetApp, SLOW, t, where } from './helpers/app.tsx';
import { startBackend, TRIP } from './helpers/backend.ts';

// Before config.ts loads, which decides once.
vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:5000/api/v1');
  vi.stubEnv('VITE_PAYMENT_METHODS', 'mtn, orange, card');
});

const seatsPath = `/trips/${TRIP}/seats?from=douala&to=yaounde&passengers=1`;

beforeEach(() => {
  resetApp();
  setAccessToken(null);
});

test('a visitor signs in before the seats are held, and comes back to them', async () => {
  const { find } = startBackend({ signedIn: false });
  const { user } = openApp(seatsPath);
  await user.click(await screen.findByRole('button', { name: /^Seat 1A.*VIP seat/ }, SLOW));
  await user.click(screen.getByRole('button', { name: t('seats.signIn') }));
  await waitFor(() => expect(where()).toContain('/sign-in?next='));
  expect(decodeURIComponent(where()!)).toContain(`${seatsPath}&seats=1A`);
  expect(find('post', `/trips/${TRIP}/seat-locks`)).toHaveLength(0);
});

test('from seats to a paid ticket', async () => {
  const { find } = startBackend();
  const { user } = openApp(seatsPath);
  await user.click(await screen.findByRole('button', { name: /^Seat 1A/ }, SLOW));
  await user.click(screen.getByRole('button', { name: t('seats.continue') }));

  await screen.findByLabelText(t('checkout.name'), {}, SLOW);
  expect(screen.getByRole('timer')).toBeInTheDocument();
  expect(find('post', `/trips/${TRIP}/seat-locks`)[0]!.body)
    .toEqual({ seats: ['1A'], from: 'douala', to: 'yaounde' });
  // The backend sets the deadline, so the demo's is not shown.
  expect(screen.queryByText(t('checkout.payBy'))).toBeNull();
  await user.click(screen.getByRole('radio', { name: new RegExp(`^${t('checkout.payNow')}`) }));
  await user.click(screen.getByRole('button', { name: /^Reserve and pay 8,000/ }));

  await screen.findByRole('heading', { name: t('paymentStatus.pending') }, SLOW);
  expect(screen.queryByRole('button', { name: t('pay.cancel') })).toBeNull();
  await user.click(screen.getByRole('button', { name: t('pay.previewApprove') }));
  await user.click(await screen.findByRole('link', { name: t('pay.viewTicket') }, SLOW));

  expect(await screen.findByText('TK-0001', {}, SLOW)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: t('booking.cancel') }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText(/You’ll get 4,000 XAF back/)).toBeInTheDocument();
});

test('coming back from the payment provider opens the payment', async () => {
  startBackend({
    override: ({ method, url }) => (method === 'get' && url === '/payments' ? {
      data: [{
        id: 'p1', reference: 'PAY-1', bookingId: 'b'.repeat(24), userId: 'u1', initiatedBy: 'u1',
        method: 'card', amount: 8000, status: 'successful', nextAction: null, completedAt: null,
        settlement: 'booking_confirmed', createdAt: '2026-12-23T10:00:00Z', updatedAt: '2026-12-23T10:00:00Z',
      }],
    } : undefined),
  });
  openApp('/payments/return?reference=PAY-1');
  await waitFor(() => expect(where()).toBe('/bookings/BK-TEST1/pay?payment=p1'), SLOW);
});
