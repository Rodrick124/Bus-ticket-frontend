// @vitest-environment jsdom
// What the backend added from docs/BACKEND_REQUESTS.md, opened in the real app: the limit on unpaid
// bookings, the language of messages, popular routes, news for staff, agents' work and new companies.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { localDate } from '../src/domain/time.ts';
import { setAccessToken } from '../src/services/api.ts';
import type { Role } from '../src/types/domain.ts';
import {
  formatMoney, openApp, resetApp, SLOW, t, where,
} from './helpers/app.tsx';
import {
  BOOKING, type Call, passenger, startBackend, TRIP,
} from './helpers/backend.ts';

// Before config.ts loads, which decides once.
vi.hoisted(() => vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:5000/api/v1'));

beforeEach(() => {
  resetApp();
  setAccessToken(null);
});

type Answer = ReturnType<NonNullable<NonNullable<Parameters<typeof startBackend>[0]>['override']>>;

// For every test, because the site keeps the list of cities for some minutes.
const route = {
  id: 'r1', operatorId: 'op1', origin: { city: 'Douala' }, destination: { city: 'Kribi' }, stops: [],
  estimatedDurationMinutes: 180,
};

/** The backend for someone signed in. `rest` answers first. */
function as(role: Role, rest: (at: string, call: Call) => Answer = () => undefined) {
  let user = {
    ...passenger, role, language: 'fr', operatorId: role === 'operator' || role === 'agent' ? 'op1' : null,
  };
  return startBackend({
    override: (call) => {
      const at = `${call.method} ${call.url}`;
      const own = rest(at, call);
      if (own) return own;
      if (at === 'post /auth/refresh-token') return { data: { accessToken: 'token', user } };
      if (at === 'get /auth/me') return { data: user };
      if (at === 'get /routes') return { data: [route] };
      if (at === 'patch /users/me') {
        user = { ...user, ...call.body };
        return { data: user };
      }
      return undefined;
    },
  });
}

const limit = {
  status: 409, message: 'You already have 3 unpaid bookings. Pay or cancel one first',
  errors: [{ code: 'UNPAID_LIMIT', message: '3 of 3 unpaid bookings' }],
};

test('a passenger over the limit of unpaid bookings is told on the seat page', async () => {
  as('passenger', (at) => (at === `post /trips/${TRIP}/seat-locks` ? limit : undefined));
  const { user } = openApp(`/trips/${TRIP}/seats?from=douala&to=yaounde&passengers=1`);
  await user.click(await screen.findByRole('button', { name: /^Seat 1A/ }, SLOW));
  await user.click(screen.getByRole('button', { name: t('seats.continue') }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(t('apiError.UNPAID_LIMIT'));
  expect(within(alert).getByRole('link', { name: t('common.myBookings') }))
    .toHaveAttribute('href', '/passenger/bookings');
  expect(where()).toContain(`/trips/${TRIP}/seats`);
});

test('a new account gets its messages in the language of the site', async () => {
  const { find } = startBackend({
    signedIn: false,
    override: ({ url }) => {
      if (url === '/auth/refresh-token') return { status: 401 };
      if (url === '/routes') return { data: [route] };
      return url === '/auth/register' ? { data: { accessToken: 'token', user: passenger } } : undefined;
    },
  });
  const { user } = openApp('/register');
  await user.type(await screen.findByLabelText(t('account.name'), {}, SLOW), 'Ama Test');
  await user.type(screen.getByLabelText(t('auth.email')), 'ama@example.com');
  await user.type(screen.getByLabelText(t('account.phone')), '677123456');
  await user.type(screen.getByLabelText(t('auth.password')), 'Secret123');
  await user.click(screen.getByRole('button', { name: t('common.createAccount') }));
  await waitFor(() => expect(find('post', '/auth/register')[0]?.body).toMatchObject({ language: 'en' }));
});

test('the language of messages is separate from the language of the site', async () => {
  const { find } = as('passenger');
  const { user } = openApp('/passenger/settings');
  const choice = await screen.findByLabelText(t('settings.messageLanguage'), {}, SLOW);
  expect(choice).toHaveValue('fr');
  expect(screen.getByLabelText(t('settings.languageLabel'))).toHaveValue('en');
  await user.selectOptions(choice, 'en');
  await waitFor(() => expect(find('patch', '/users/me')[0]?.body).toEqual({ language: 'en' }));
  await waitFor(() => expect(choice).toHaveValue('en'));
});

test('the counter says which language the customer reads', async () => {
  const { find } = as('agent');
  const { user } = openApp(`/agent/new-booking?trip=${TRIP}`);
  await user.click(await screen.findByRole('button', { name: /^Seat 1A/ }, SLOW));
  await user.type(screen.getByLabelText(t('account.name')), 'Ama Test');
  await user.type(screen.getByLabelText(t('account.phone')), '677123456');
  expect(screen.getByLabelText(t('counterSale.language'))).toHaveValue('fr');
  await user.selectOptions(screen.getByLabelText(t('counterSale.language')), 'en');
  await user.click(screen.getByRole('button', { name: t('counterSale.sell') }));
  await waitFor(() => expect(find('post', '/bookings')[0]?.body).toMatchObject({ language: 'en' }));
});

test('the home page shows popular routes, and searches on the day of the next bus', async () => {
  const nextDeparture = new Date(Date.now() + 5 * 86_400_000).toISOString();
  as('passenger', (at) => (at === 'get /routes/popular' ? {
    data: [{
      from: 'Douala', to: 'Yaoundé', operatorCount: 3, lowestFare: 6000, currency: 'XAF', nextDeparture,
    }],
  } : undefined));
  openApp('/');
  expect(await screen.findByRole('heading', { name: t('home.popularTitle') }, SLOW)).toBeInTheDocument();
  const link = screen.getByRole('link', { name: /Douala to Yaoundé/ });
  expect(link).toHaveTextContent(formatMoney(6000));
  expect(link).toHaveTextContent(t('home.operatorsOnRoute', { count: 3 }));
  expect(link.getAttribute('href')).toContain(`from=douala&to=yaounde&date=${localDate(nextDeparture)}`);
});

test('without popular routes the home page still shows where buses go', async () => {
  as('passenger', (at) => (at === 'get /routes/popular' ? { status: 503 } : undefined));
  openApp('/');
  expect(await screen.findByRole('heading', { name: t('home.destinations') }, SLOW)).toBeInTheDocument();
  expect(screen.queryByText(t('home.popularTitle'))).toBeNull();
});

const news = (type: string, data: object) => ({
  id: 'n1', type, title: 'Titre', body: 'Texte du message.', data, read: false,
  createdAt: '2026-12-28T10:00:00.000Z',
});

test('an operator reads about a refund, and goes to the booking to pay it', async () => {
  const { find } = as('operator', (at) => {
    if (at === 'get /notifications') return { data: [news('operator_refund_due', { refundId: 'r1' })] };
    if (at === 'get /notifications/unread-count') return { data: { unread: 1 } };
    if (at === 'patch /notifications/n1/read') return { data: {} };
    return at === 'get /refunds/r1' ? { data: { id: 'r1', bookingId: BOOKING } } : undefined;
  });
  const { user } = openApp('/operator/notifications');
  const link = await screen.findByRole('link', { name: t('notificationTitle.payoutDue') }, SLOW);
  expect(screen.getByText('Texte du message.')).toHaveAttribute('lang', 'fr');
  expect(within(screen.getByRole('navigation')).getByText(t('passenger.unread', { count: 1 }))).toBeInTheDocument();
  await user.click(link);
  // The link has the ID, but the page shows the reference people know.
  await waitFor(() => expect(where()).toBe('/operator/reservations/BK-TEST1'), SLOW);
  expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('BK-TEST1');
  expect(find('patch', '/notifications/n1/read')).toHaveLength(1);
});

test('an administrator chooses which news comes by email', async () => {
  const types = { admin_application: true, admin_payment_account: true, admin_settlement: false };
  const list = Object.entries(types).map(([type, email]) => ({
    type, label: type, channels: { in_app: true, email, sms: false },
  }));
  const { find } = as('admin', (at) =>
    (at.endsWith('/notifications/preferences') ? { data: list } : undefined));
  const { user } = openApp('/admin/account');
  const box = await screen.findByRole('checkbox', { name: t('notificationTitle.settlement') }, SLOW);
  expect(box).not.toBeChecked();
  expect(screen.getByRole('checkbox', { name: t('notificationTitle.application') })).toBeChecked();
  await user.click(box);
  await user.click(within(box.closest('form')!).getByRole('button', { name: t('account.save') }));
  await waitFor(() => expect(find('patch', '/notifications/preferences')[0]?.body)
    .toEqual({ preferences: { admin_settlement: { email: true } } }));
});

test('an agent has no news page or email choices, but chooses a language', async () => {
  const { find } = as('agent');
  openApp('/agent/account');
  expect(await screen.findByLabelText(t('settings.messageLanguage'), {}, SLOW)).toBeInTheDocument();
  expect(screen.queryByText(t('settings.emailMeAbout'))).toBeNull();
  expect(screen.queryByRole('link', { name: t('passenger.notifications') })).toBeNull();
  expect(find('get', '/notifications')).toHaveLength(0);
});

test('reports show what each person did at the counter', async () => {
  const person = {
    agentId: 'a1', fullName: 'Paul Agent', stationName: 'Akwa', bookings: 42, seats: 57,
    cashCollected: 342000, cashRefunded: 6000, ticketsChecked: 118, lastActiveAt: '2026-12-28T16:20:00.000Z',
  };
  as('operator', (at) => {
    if (at === 'get /operator/dashboard') {
      return { data: { trips: { trips: 0, cancelledTrips: 0, bookedSeats: 0, bookableSeats: 0, rate: 0 } } };
    }
    if (at === 'get /reports/agents') {
      return {
        data: {
          rows: [person, {
            ...person, agentId: null, fullName: null, stationName: null, cashRefunded: 0, lastActiveAt: null,
          }],
        },
      };
    }
    return at.startsWith('get /reports/') ? { data: { rows: [], totals: {} } } : undefined;
  });
  openApp('/operator/analytics');
  const row = (await screen.findByText('Paul Agent', {}, SLOW)).closest('li')!;
  expect(row).toHaveTextContent(t('agentReport.collected', { amount: formatMoney(342000) }));
  expect(row).toHaveTextContent(t('agentReport.refunded', { amount: formatMoney(6000) }));
  expect(row).toHaveTextContent(t('agentReport.tickets', { count: 118 }));
  expect(screen.getByText(t('agentReport.unknown'))).toBeInTheDocument();
});

test('an administrator adds a company, and a used name or email is shown on its field', async () => {
  let isTaken = true;
  const { find } = as('admin', (at) => {
    if (at !== 'post /admin/operators') return undefined;
    return isTaken ? {
      status: 409,
      message: 'An operator with this name already exists',
      errors: [
        { field: 'company.name', message: 'An operator with this name already exists' },
        { field: 'owner.email', message: 'An account with this email already exists' },
      ],
    } : { status: 201, data: { id: 'op9', name: 'New Lines' } };
  });
  const { user } = openApp('/admin/operators');
  await user.click(await screen.findByRole('button', { name: t('addCompany.title') }, SLOW));
  const form = within(screen.getByRole('form', { name: t('addCompany.title') }));
  const save = form.getByRole('button', { name: t('addCompany.title') });
  await user.click(save);
  expect(await form.findByText(t('validation.companyName'))).toBeInTheDocument();
  expect(find('post', '/admin/operators')).toHaveLength(0);

  await user.type(form.getByLabelText(t('addCompany.name')), 'New Lines');
  await user.type(form.getByLabelText(t('addCompany.city')), 'Douala');
  await user.type(form.getByLabelText(t('account.name')), 'Eve Owner');
  const [companyEmail, ownerEmail] = form.getAllByLabelText(t('account.email'));
  const [companyPhone, ownerPhone] = form.getAllByLabelText(t('account.phone'));
  await user.type(companyEmail!, 'contact@example.com');
  await user.type(ownerEmail!, 'eve@example.com');
  await user.type(companyPhone!, '233420000');
  await user.type(ownerPhone!, '677123456');
  await user.click(save);
  expect(await form.findByText(t('validation.agencyName'))).toBeInTheDocument();
  expect(form.getByText(t('validation.emailUsed'))).toBeInTheDocument();

  isTaken = false;
  await user.click(save);
  await waitFor(() => expect(where()).toBe('/admin/operators/op9'), SLOW);
  expect(find('post', '/admin/operators').at(-1)!.body).toEqual({
    company: {
      name: 'New Lines', email: 'contact@example.com', phone: '233420000', address: { city: 'Douala' },
    },
    owner: { fullName: 'Eve Owner', email: 'eve@example.com', phone: '677123456' },
  });
});
