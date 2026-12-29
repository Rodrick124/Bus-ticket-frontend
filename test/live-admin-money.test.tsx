// @vitest-environment jsdom
// Bookings, payments, refunds and reports of every company, for administrators with a backend.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { setAccessToken } from '../src/services/api.ts';
import {
  formatMoney, openApp, resetApp, SLOW, t,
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

const payment = {
  id: 'p1', reference: 'PAY-1', bookingId: BOOKING, userId: 'u1', initiatedBy: 'u1', operatorId: 'op1',
  method: 'mtn_momo', amount: 8000, status: 'pending', payerPhone: '+237677123456', nextAction: null,
  failureReason: null, completedAt: null, settlement: null, createdAt: '2026-12-23T10:00:00Z',
  updatedAt: '2026-12-23T10:00:00Z',
};
const refund = {
  id: 'r1', reference: 'RF-1', paymentId: 'p1', bookingId: BOOKING, amount: 4000, method: 'cash',
  reason: 'customer_cancellation', status: 'awaiting_payout', failureReason: null,
  createdAt: '2026-12-23T10:00:00Z',
};

type Answer = ReturnType<NonNullable<NonNullable<Parameters<typeof startBackend>[0]>['override']>>;

function admin(rest: (at: string, call: Call) => Answer = () => undefined) {
  const user = { ...passenger, id: 'boss', role: 'admin' };
  return startBackend({
    override: (call) => {
      const at = `${call.method} ${call.url}`;
      if (at === 'post /auth/refresh-token') return { data: { accessToken: 'token', user } };
      if (at === 'get /auth/me') return { data: user };
      if (at === 'get /operators') {
        return {
          data: [
            { id: 'op1', name: 'Fresh Lines', status: 'approved' },
            { id: 'op2', name: 'Not Yet', status: 'pending' },
          ],
        };
      }
      return rest(at, call);
    },
  });
}

const charts = (at: string): Answer => {
  const rows = {
    'get /reports/revenue': [{ period: '2026-12', payments: 5, gross: 45000, refunds: 0, net: 45000 }],
    'get /reports/bookings': [{ period: '2026-12-27', bookings: 7, seats: 9, cancelled: 0, refunded: 0, expired: 0 }],
    'get /reports/routes': [{ from: 'Douala', to: 'Kribi', bookings: 2, seats: 3, fares: 9000 }],
    'get /reports/operators': [{ operatorId: 'op1', operator: 'Fresh Lines', net: 41000 }],
    'get /reports/payment-methods': [{ method: 'cash', payments: 5, gross: 45000, refunds: 0, net: 45000 }],
  }[at];
  return rows && { data: { rows, totals: {} } };
};

test('the overview shows the platform’s money, and no sample notice', async () => {
  const { find } = admin((at) => (at === 'get /admin/dashboard' ? {
    data: {
      totals: {
        users: 17, usersByRole: { passenger: 12, operator: 2, agent: 3 },
        operatorsByStatus: { approved: 4, suspended: 1, pending: 3 },
        buses: 21, trips: 340, bookings: 55, revenue: { gross: 700000, refunds: 10000, net: 690000 },
      },
      period: { revenue: { gross: 90000, refunds: 5000, net: 85000 }, bookings: { total: 9, seatsSold: 14 } },
      commission: { outstanding: 1700 },
      paymentAccounts: { awaitingVerification: 0 },
      pendingPayments: { count: 6, amount: 30000 },
      pendingRefunds: { count: 2, amount: 6000 },
      recentTransactions: [{ ...payment, status: 'partially_refunded', operator: { id: 'op1', name: 'Fresh Lines' } }],
    },
  } : charts(at)));
  openApp('/admin/dashboard');
  expect(await screen.findByText(formatMoney(85000), {}, SLOW)).toBeInTheDocument();
  expect(screen.getByText(t('refundAdmin.waiting', { count: 2 }), { exact: false })).toBeInTheDocument();
  expect(screen.getByText(t('adminStat.agencies'), { selector: 'dt' }).nextSibling).toHaveTextContent('5');
  expect(screen.getByText(t('operatorAdmin.waiting', { count: 3 }), { exact: false })).toBeInTheDocument();
  const numbers = {
    users: '17', travelers: '12', buses: '21', trips: '340', bookings: '55', pendingPayments: '6',
    revenue: formatMoney(690000),
  };
  for (const [key, value] of Object.entries(numbers)) {
    expect(screen.getAllByText(t(`adminStat.${key}`), { selector: 'dt' })[0]!.nextSibling?.textContent).toBe(value);
  }
  expect(screen.getByText(t('adminPayment.partlyRefunded'))).toBeInTheDocument();
  expect(screen.queryByRole('complementary', { name: t('common.previewLabel') })).toBeNull();
  // One request has all the numbers.
  expect(find('get', '/users')).toHaveLength(0);

  // The charts: income by month, bookings by day, and rankings of the last 30 days.
  expect(await screen.findByText(t('platformCharts.revenue'), { selector: 'h2' }, SLOW)).toBeInTheDocument();
  expect(screen.getByRole('row', { name: /Dec 2026/, hidden: true })).toHaveTextContent(formatMoney(45000));
  expect(screen.getByText(t('trip.route', { from: 'Douala', to: 'Kribi' }))).toBeInTheDocument();
  expect(screen.getByText(formatMoney(41000))).toBeInTheDocument();
  expect(find('get', '/reports/revenue')[0]!.params.period).toBe('month');
  expect(find('get', '/reports/bookings')[0]!.params.period).toBe('day');
});

test('bookings can be narrowed to one company, and cancelling needs a reason', async () => {
  const { find, setStatus } = admin();
  setStatus('confirmed');
  const { user } = openApp('/admin/bookings');
  await screen.findByRole('link', { name: 'BK-TEST1' }, SLOW);
  const company = screen.getByLabelText(t('trip.agency'));
  await within(company).findByRole('option', { name: 'Fresh Lines' });
  expect(within(company).queryByRole('option', { name: 'Not Yet' })).toBeNull();
  await user.selectOptions(company, 'op1');
  await waitFor(() => expect(find('get', '/bookings').at(-1)!.params.operator).toBe('op1'));

  await user.click(await screen.findByRole('link', { name: 'BK-TEST1' }));
  const cancel = await screen.findByRole('button', { name: t('booking.cancel') }, SLOW);
  expect(screen.getByRole('link', { name: 'Douala to Yaoundé' })).toHaveAttribute('href', `/admin/trips/${TRIP}`);
  expect(screen.queryByText(t('refundAdmin.extraText'))).toBeNull();
  await user.click(cancel);
  expect(screen.getByText(t('validation.reason'))).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.type(screen.getByLabelText(t('agency.reason')), 'Complaint from the customer');
  await user.click(cancel);
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: t('agency.yesCancel') }));
  await waitFor(() => expect(find('patch', `/bookings/${BOOKING}/cancel`)[0]?.body)
    .toEqual({ reason: 'Complaint from the customer' }));
});

test('an open payment is checked with the provider, and each booking is asked for once', async () => {
  let status = 'pending';
  const { find } = admin((at) => {
    if (at === 'get /payments') return { data: [{ ...payment, status }, { ...payment, id: 'p2', reference: 'PAY-2', status: 'failed', failureReason: 'Not enough money' }] };
    if (at === 'post /payments/p1/verify') {
      status = 'successful';
      return { data: { ...payment, status } };
    }
    return undefined;
  });
  const { user } = openApp('/admin/payments?state=pending&method=mtn&from=2026-12-01');
  const check = await screen.findByRole('button', { name: `${t('paymentAdmin.check')}, PAY-1` }, SLOW);
  expect(find('get', '/payments')[0]!.params)
    .toMatchObject({ status: 'pending', method: 'mtn_momo', dateFrom: '2026-12-01' });
  expect(screen.getByText('Not enough money')).toBeInTheDocument();
  await user.click(check);
  await waitFor(() => expect(screen.queryByRole('button', { name: /PAY-1/ })).toBeNull());
  expect(find('get', `/bookings/${BOOKING}`)).toHaveLength(1);
});

test('refunds start with those to pay out, and a refused one is sent again', async () => {
  let paid = false;
  const { find } = admin((at, { params }) => {
    if (at === 'get /refunds') {
      if (params.status === 'failed') return { data: [{ ...refund, id: 'r2', reference: 'RF-2', method: 'orange_money', status: 'failed', failureReason: 'Closed wallet' }] };
      return { data: paid ? [] : [refund] };
    }
    if (at === 'post /refunds/r1/complete') {
      paid = true;
      return { data: { ...refund, status: 'successful' } };
    }
    if (at === 'post /refunds/r2/retry') return { data: { ...refund, id: 'r2', status: 'failed' } };
    return undefined;
  });
  const { user } = openApp('/admin/refunds');
  await user.click(await screen.findByRole('button', { name: `${t('reservations.payOut')}, RF-1` }, SLOW));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByText(/Ama Test/)).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', { name: t('reservations.payOutYes') }));
  expect(await screen.findByText(t('refundAdmin.none'))).toBeInTheDocument();
  expect(find('get', '/refunds').find(({ params }) => params.sort)!.params)
    .toMatchObject({ status: 'awaiting_payout', sort: 'createdAt' });

  await user.click(await screen.findByRole('button', { name: t('operatorAdmin.review') }));
  expect(await screen.findByText('Closed wallet')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: `${t('refundAdmin.retry')}, RF-2` }));
  await waitFor(() => expect(find('post', '/refunds/r2/retry')).toHaveLength(1));
});

test('more can be refunded after a cancellation, but not more than was paid', async () => {
  const refunds = [refund];
  const ended = {
    status: 'refunded', payment: { paymentId: 'p1', method: 'cash', amount: 8000, recordedAt: payment.createdAt },
  };
  let view: Record<string, unknown> | undefined;
  const backend = admin((at) => {
    if (at === 'get /refunds') return { data: refunds };
    if (view && (at === 'get /bookings/reference/BK-TEST1' || at === `get /bookings/${BOOKING}`)) return { data: view };
    if (at === 'post /payments/p1/refunds') {
      refunds.push({ ...refund, id: 'r9', reason: 'manual' });
      return { data: refunds[1] };
    }
    return undefined;
  });
  view = {
    id: BOOKING, reference: 'BK-TEST1', tripId: 't', operatorId: 'op1', userId: 'u1', createdById: 'u1',
    paymentStatus: 'partially_refunded', trip: { operatorName: 'Fresh Lines' }, totalAmount: 8000,
    from: { key: '0', city: 'Douala', stationName: null, scheduledAt: payment.createdAt },
    to: { key: '1', city: 'Yaoundé', stationName: null, scheduledAt: payment.createdAt },
    passengers: [{ seat: '1A', seatClass: 'vip', price: 8000, fullName: 'Ama Test' }],
    contact: { fullName: 'Ama Test', phone: null, email: null }, paymentDeadline: null, refundedAmount: 4000,
    selfServiceUntil: payment.createdAt, refundIfCancelledNow: null, ticketId: null,
    cancellationReason: null, createdAt: payment.createdAt, ...ended,
  };
  const { user } = openApp('/admin/bookings/BK-TEST1');
  const amount = await screen.findByLabelText(t('refundAdmin.amount'), {}, SLOW);
  // 8,000 was paid and 4,000 is going back.
  expect(amount).toHaveValue('4000');
  await user.clear(amount);
  await user.type(amount, '4001');
  await user.type(screen.getByLabelText(t('agency.reason')), 'Long delay');
  const send = screen.getByRole('button', { name: t('refundAdmin.extra') });
  await user.click(send);
  expect(screen.getByText(t('validation.refundAmount'))).toBeInTheDocument();
  await user.clear(amount);
  await user.type(amount, '4000');
  await user.click(send);
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: t('refundAdmin.extraYes') }));
  await waitFor(() => expect(backend.find('post', '/payments/p1/refunds')[0]?.body)
    .toEqual({ amount: 4000, note: 'Long delay' }));
  await waitFor(() => expect(screen.queryByLabelText(t('refundAdmin.amount'))).toBeNull());
});

test('reports compare the companies, or show one', async () => {
  const { find } = admin((at) => {
    if (at === 'get /reports/operators') {
      return {
        data: {
          rows: [{
            operatorId: 'op1', operator: 'Fresh Lines', bookings: 3, seats: 5, cancelledBookings: 1,
            gross: 9000, refunds: 1000, net: 8000, trips: 2, occupancy: 12.5,
          }],
        },
      };
    }
    return at.startsWith('get /reports/') ? { data: { rows: [], totals: {} } } : undefined;
  });
  const { user } = openApp('/admin/analytics');
  expect(await screen.findByRole('link', { name: 'Fresh Lines' }, SLOW)).toHaveAttribute('href', '/admin/operators/op1');
  expect(screen.getByText(formatMoney(8000))).toBeInTheDocument();
  const company = screen.getByLabelText(t('trip.agency'));
  await within(company).findByRole('option', { name: 'Fresh Lines' });
  await user.selectOptions(company, 'op1');
  await waitFor(() => expect(find('get', '/reports/revenue').at(-1)!.params.operator).toBe('op1'));
  await waitFor(() => expect(screen.queryByText(t('reports.companies'))).toBeNull());
  expect(find('get', '/reports/operators')).toHaveLength(1);
});

test('the audit log shows and filters actions in words', async () => {
  const { find } = admin((at) => (at === 'get /audit-logs' ? {
    data: [
      { id: 'a1', action: 'booking.cancel', targetType: 'Booking', targetId: 'x1', createdAt: '2026-12-25T07:00:00Z' },
      { id: 'a2', action: 'something.new', targetType: 'Thing', targetId: 'x2', createdAt: '2026-12-25T07:00:00Z' },
    ],
  } : undefined));
  const { user } = openApp('/admin/audit');
  expect(await screen.findByText(t('auditAction.booking.cancel'), { selector: 'p' }, SLOW))
    .toHaveTextContent(`· ${t('auditTarget.Booking')} x1`);
  // One this site doesn't know yet stays readable.
  expect(screen.getByText('something.new')).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText(t('audit.action')), 'booking.cancel');
  await user.click(screen.getByRole('button', { name: t('operatorAdmin.find') }));
  await waitFor(() => expect(find('get', '/audit-logs').at(-1)!.params.action)
    .toBe('booking.cancel'));
});
