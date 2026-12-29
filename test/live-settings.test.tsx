// @vitest-environment jsdom
// The platform settings with a backend, opened in the real app.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { setAccessToken } from '../src/services/api.ts';
import type { PlatformRules } from '../src/types/settings.ts';
import { openApp, resetApp, SLOW, t, where } from './helpers/app.tsx';
import { passenger, startBackend } from './helpers/backend.ts';

// Before config.ts loads, which decides once.
vi.hoisted(() => vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:5000/api/v1'));

beforeEach(() => {
  resetApp();
  setAccessToken(null);
});

const own = {
  bookings: {
    paymentWindowMinutes: 15, seatHoldMinutes: 5, cancelCutoffHours: 2, reminderHours: 24,
    maxUnpaidBookings: 3, maxUnpaidSeats: 10,
    refundSteps: [{ hoursBefore: 24, percent: 100 }, { hoursBefore: 2, percent: 50 }],
  },
  security: { maxFailedSignIns: 5, lockMinutes: 15, sessionDays: 7 },
};
const start: PlatformRules = {
  ...own,
  defaults: own,
  limits: {
    paymentWindowMinutes: [5, 1440], seatHoldMinutes: [2, 30], cancelCutoffHours: [0, 72],
    maxUnpaidBookings: [1, 10], maxUnpaidSeats: [1, 30],
    reminderHours: [1, 72], refundHours: [0, 720], refundSteps: [1, 5], maxFailedSignIns: [3, 10],
    lockMinutes: [5, 120], sessionDays: [1, 30],
  },
  version: 0,
  updatedAt: null,
  updatedBy: null,
};

function backend(role: 'admin' | 'super_admin', isStale = false) {
  let rules = start;
  const user = { ...passenger, id: 'boss', role };
  return startBackend({
    override: ({ method, url, body }) => {
      if (url === '/auth/refresh-token') return { data: { accessToken: 'token', user } };
      if (url === '/auth/me') return { data: user };
      if (method === 'put' && isStale) return { status: 409, message: 'Someone else changed the settings meanwhile' };
      if (method === 'put') {
        const section = url.split('/').at(-1)!;
        rules = {
          ...rules, [section]: body!.settings, version: rules.version + 1, updatedAt: '2026-12-28T10:00:00.000Z', updatedBy: 'Boss Test',
        };
      }
      return url.startsWith('/settings') ? { data: rules } : undefined;
    },
  });
}
const form = (name: string) => screen.findByRole('form', { name }, SLOW);

test('a super admin changes the booking rules, then security, each from the newest version', async () => {
  const { find } = backend('super_admin');
  const { user } = openApp('/admin/settings');
  const bookings = within(await form(t('platformRules.bookings')));
  expect(screen.getByText(t('platformRules.unchanged'))).toBeInTheDocument();
  const hold = bookings.getByLabelText(t('ruleName.seatHoldMinutes'));
  const save = bookings.getByRole('button', { name: t('platformSettings.save') });
  await user.clear(hold);
  await user.type(hold, '99');
  await user.click(save);
  expect(bookings.getByText(t('validation.outOfRange'))).toBeInTheDocument();
  await user.clear(hold);
  await user.type(hold, '10');
  const unpaid = bookings.getByLabelText(t('ruleName.maxUnpaidBookings'));
  await user.clear(unpaid);
  await user.type(unpaid, '2');

  // A third step, typed last but with the longest notice.
  await user.click(bookings.getByRole('button', { name: t('platformRules.addStep') }));
  await user.type(bookings.getByLabelText(t('platformRules.stepHours', { number: 3 })), '48');
  const percent = bookings.getByLabelText(t('platformRules.stepPercent', { number: 3 }));
  await user.type(percent, '90');
  await user.click(save);
  expect(bookings.getByText(t('validation.refundOrder'))).toBeInTheDocument();
  expect(find('put', '/settings/bookings')).toHaveLength(0);
  await user.clear(percent);
  await user.type(percent, '100');
  await user.click(save);
  await waitFor(() => expect(find('put', '/settings/bookings')[0]?.body).toEqual({
    version: 0,
    settings: {
      ...own.bookings,
      seatHoldMinutes: 10,
      maxUnpaidBookings: 2,
      refundSteps: [{ hoursBefore: 48, percent: 100 }, ...own.bookings.refundSteps],
    },
  }));

  const security = within(await form(t('platformSettings.security')));
  const days = security.getByLabelText(t('ruleName.sessionDays'));
  await user.clear(days);
  await user.type(days, '3');
  await user.click(security.getByRole('button', { name: t('platformSettings.save') }));
  await waitFor(() => expect(find('put', '/settings/security')[0]?.body).toEqual({
    version: 1, settings: { ...own.security, sessionDays: 3 },
  }));
});

test('a change by someone else is not overwritten', async () => {
  backend('super_admin', true);
  const { user } = openApp('/admin/settings');
  const security = within(await form(t('platformSettings.security')));
  await user.click(security.getByRole('button', { name: t('platformSettings.save') }));
  expect(await security.findByText(t('apiError.CONFLICT'))).toBeInTheDocument();
});

test('an admin neither sees the link nor opens the page', async () => {
  const { find } = backend('admin');
  openApp('/admin/settings');
  await waitFor(() => expect(where()).toBe('/admin/dashboard'), SLOW);
  expect(screen.queryByRole('link', { name: t('platformSettings.title') })).toBeNull();
  expect(find('get', '/settings')).toHaveLength(0);
});
