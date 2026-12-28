// @vitest-environment jsdom
// Payment accounts and commission with a backend, opened in the real app.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { localDate, toUtc } from '../src/domain/time.ts';
import { setAccessToken } from '../src/services/api.ts';
import {
  formatMoney, openApp, resetApp, SLOW, t,
} from './helpers/app.tsx';
import { BOOKING, type Call, passenger, startBackend } from './helpers/backend.ts';

// Before config.ts loads, which decides once.
vi.hoisted(() => {
  vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:5000/api/v1');
  vi.stubEnv('VITE_PAYMENT_METHODS', 'mtn, orange, card');
});

beforeEach(() => {
  resetApp();
  setAccessToken(null);
});

const account = {
  id: 'a1', operatorId: 'op1', provider: 'mtn_momo', environment: 'sandbox', merchantId: 'FRESH-1',
  webhook: { route: 'shared', callbackUrl: 'https://api.example/webhooks/payments/mtn_momo' },
  verificationStatus: 'pending', rejectionReason: null, status: 'inactive', activatedAt: null,
  suspensionReason: null, createdAt: '2026-12-01T10:00:00.000Z',
};
const totals = {
  charged: 1200, refundAdjustments: -300, otherAdjustments: 0, settled: 500, outstanding: 400,
};
const settlement = {
  id: 's1', reference: 'ST-1', operatorId: 'op1', amount: 400, method: 'bank_transfer',
  externalReference: 'VIR-42', paidAt: '2026-12-02T00:00:00.000Z', note: null, status: 'submitted',
  rejectionReason: null, createdAt: '2026-12-02T10:00:00.000Z',
};

type Answer = ReturnType<NonNullable<NonNullable<Parameters<typeof startBackend>[0]>['override']>>;

function backend(role: 'operator' | 'agent' | 'admin', rest: (call: Call, at: string) => Answer) {
  const user = { ...passenger, id: 'staff', role, operatorId: role === 'admin' ? null : 'op1' };
  return startBackend({
    override: (call) => {
      const at = `${call.method} ${call.url}`;
      if (at === 'post /auth/refresh-token') return { data: { accessToken: 'token', user } };
      if (at === 'get /auth/me') return { data: user };
      if (at === 'get /operators') return { data: [{ id: 'op1', name: 'Fresh Lines', status: 'approved' }] };
      return rest(call, at);
    },
  });
}

test('a company adds a payment account, and every detail is needed', async () => {
  const { find } = backend('operator', (_call, at) => (at === 'post /payment-accounts' ? { status: 201, data: account } : undefined));
  const { user } = openApp('/operator/payment-accounts');
  expect(await screen.findByText(t('payAccount.noneActive'), {}, SLOW)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: t('payAccount.add') }));
  await user.type(screen.getByLabelText(t('payAccount.merchantId')), 'FRESH-1');
  await user.click(screen.getByRole('button', { name: t('payAccount.send') }));
  expect(screen.getAllByText(t('validation.credential'))).toHaveLength(3);
  expect(find('post', '/payment-accounts')).toHaveLength(0);
  for (const name of ['subscriptionKey', 'apiUser', 'apiKey']) {
    const field = screen.getByLabelText(t(`payCredential.${name}`));
    expect(field).toHaveAttribute('type', 'password');
    await user.type(field, `${name}-1`);
  }
  await user.click(screen.getByRole('button', { name: t('payAccount.send') }));
  expect(await screen.findByText(t('payAccountState.checking'))).toBeInTheDocument();
  expect(find('post', '/payment-accounts')[0]!.body).toEqual({
    provider: 'mtn_momo', merchantId: 'FRESH-1',
    credentials: { subscriptionKey: 'subscriptionKey-1', apiUser: 'apiUser-1', apiKey: 'apiKey-1' },
  });
});

test('a correction can keep the details that were sent', async () => {
  const { find } = backend('operator', (call, at) => {
    if (at === 'get /payment-accounts') return { data: [account, { ...account, id: 'a0', merchantId: 'OLD', status: 'active', activatedAt: account.createdAt }] };
    return call.method === 'patch' ? { data: { ...account, merchantId: 'FRESH-12' } } : undefined;
  });
  const { user } = openApp('/operator/payment-accounts');
  await user.click(await screen.findByRole('button', { name: t('agency.editLabel', { name: 'FRESH-1' }) }, SLOW));
  // The one in use can't be changed.
  expect(screen.queryByRole('button', { name: t('agency.editLabel', { name: 'OLD' }) })).toBeNull();
  await user.type(screen.getByLabelText(t('payAccount.merchantId')), '2');
  await user.click(screen.getByRole('button', { name: t('payAccount.send') }));
  await waitFor(() => expect(find('patch', '/payment-accounts/a1')[0]?.body).toEqual({ merchantId: 'FRESH-12' }));
});

test('an administrator accepts an account, then puts it in use after a question', async () => {
  let current: Record<string, unknown> = account;
  let isRefused = true;
  const { find } = backend('admin', (_call, at) => {
    if (at === 'get /payment-accounts') return { data: [current] };
    if (at === 'post /payment-accounts/a1/verify') {
      if (isRefused) return { status: 422, message: 'The provider did not accept these credentials', errors: [{ field: 'credentials', message: 'x' }] };
      current = { ...current, verificationStatus: 'verified' };
      return { data: current };
    }
    if (at === 'post /payment-accounts/a1/activate') {
      current = { ...current, status: 'active', activatedAt: account.createdAt };
      return { data: current };
    }
    return undefined;
  });
  const values = { provider: t('payProvider.mtn_momo'), company: 'Fresh Lines' };
  const { user } = openApp('/admin/payment-accounts');
  const verify = await screen.findByRole('button', { name: t('payReview.verifyLabel', values) }, SLOW);
  await user.click(verify);
  expect(await screen.findByText(t('apiError.CREDENTIALS_REFUSED'))).toBeInTheDocument();
  isRefused = false;
  await user.click(verify);
  await user.click(await screen.findByRole('button', { name: t('payReview.activateLabel', values) }));
  expect(find('post', '/payment-accounts/a1/activate')).toHaveLength(0);
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: t('payReview.activate') }));
  expect(await screen.findByRole('button', { name: t('payReview.suspendLabel', values) })).toBeInTheDocument();
});

test('a company sees its commission and records a payment', async () => {
  const { find } = backend('operator', (_call, at) => {
    if (at === 'get /commissions/balance') return { data: { operatorId: 'op1', ...totals, awaitingConfirmation: { count: 0, amount: 0 } } };
    if (at === 'get /commissions/rates') return { data: { effective: { rate: 7.5, source: 'agency', includeCash: false } } };
    if (at === 'get /commissions/statement') {
      return {
        data: {
          operator: { id: 'op1', name: 'Fresh Lines' }, dateFrom: '2026-12-01', dateTo: '2026-12-30',
          openingBalance: 0, ...totals, closingBalance: 400,
          entries: [
            { id: 'e1', type: 'commission', amount: 1200, balance: 1200, bookingId: 'b', refundId: null, note: null, createdAt: settlement.createdAt },
            { id: 'e2', type: 'adjustment', amount: -300, balance: 900, bookingId: 'b', refundId: 'r', note: null, createdAt: settlement.createdAt },
            { id: 'e3', type: 'settlement', amount: -500, balance: 400, bookingId: null, refundId: null, note: 'ST-0', createdAt: settlement.createdAt },
          ],
        },
      };
    }
    if (at === 'post /commissions/settlements') return { status: 409, message: 'This transfer has already been declared', errors: [{ field: 'externalReference', message: 'Already used' }] };
    return undefined;
  });
  const { user } = openApp('/operator/commission');
  expect(await screen.findByText(t('commission.intro', { rate: '7.5' }), {}, SLOW)).toBeInTheDocument();
  expect(await screen.findByText(t('commissionEntry.refund'))).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: t('commission.declare') }));
  // It starts with what is owed.
  expect(screen.getByLabelText(t('commission.amount'))).toHaveValue('400');
  await user.click(screen.getByRole('button', { name: t('commission.send') }));
  expect(screen.getByText(t('validation.transferReference'))).toBeInTheDocument();
  await user.type(screen.getByLabelText(t('commission.receipt')), 'VIR-42');
  await user.click(screen.getByRole('button', { name: t('commission.send') }));
  expect(await screen.findByText(t('validation.transferUsed'))).toBeInTheDocument();
  expect(find('post', '/commissions/settlements')[0]!.body).toEqual({
    amount: 400, method: 'bank_transfer', externalReference: 'VIR-42', paidAt: toUtc(localDate(), '00:00'),
  });
});

test('an administrator sets rates and confirms a payment of commission', async () => {
  let submitted = [settlement];
  let platform = { configured: false, rate: 0, includeCash: false };
  const { find } = backend('admin', (call, at) => {
    if (at === 'get /commissions/balance') return { data: { operatorId: null, ...totals, awaitingConfirmation: { count: 1, amount: 400 } } };
    if (at === 'get /commissions/rates') return { data: { platform, agencies: [] } };
    if (at === 'get /reports/commissions') return { data: { rows: [{ operatorId: 'op1', outstanding: 400 }], totals: {} } };
    if (at === 'get /commissions/settlements') return { data: submitted };
    if (at === 'post /commissions/settlements/s1/confirm') {
      submitted = [];
      return { data: { ...settlement, status: 'confirmed' } };
    }
    if (at === 'put /commissions/rates/platform') {
      platform = { configured: true, rate: call.body!.rate as number, includeCash: call.body!.includeCash as boolean };
      return { data: { platform, agencies: [] } };
    }
    return call.method === 'post' ? { status: 201, data: {} } : undefined;
  });
  const { user } = openApp('/admin/fees');
  expect(await screen.findByText(t('commissionAdmin.noRate'), {}, SLOW)).toBeInTheDocument();
  await user.click(screen.getAllByRole('button', { name: t('commissionAdmin.changeRate') })[0]!);
  const rate = screen.getByRole('textbox', { name: t('commissionAdmin.platformRate') });
  await user.type(rate, '101');
  await user.click(screen.getByRole('button', { name: t('agency.save') }));
  expect(screen.getByText(t('validation.rate'))).toBeInTheDocument();
  await user.clear(rate);
  await user.type(rate, '7,5');
  await user.click(screen.getByRole('button', { name: t('agency.save') }));
  expect(await screen.findByText(t('commissionAdmin.rateText', { rate: '7.5' }))).toBeInTheDocument();
  expect(find('put', '/commissions/rates/platform')[0]!.body).toEqual({ rate: 7.5, includeCash: false });

  // Commission on cash sales is a separate choice, kept with the same rate.
  await user.click(screen.getAllByRole('button', { name: t('commissionAdmin.changeRate') })[0]!);
  await user.click(screen.getByRole('checkbox', { name: new RegExp(`^${t('commissionAdmin.includeCash')}`) }));
  await user.click(screen.getByRole('button', { name: t('agency.save') }));
  expect(await screen.findByText(t('commissionAdmin.rateTextCash', { rate: '7.5' }))).toBeInTheDocument();
  expect(find('put', '/commissions/rates/platform')[1]!.body).toEqual({ rate: 7.5, includeCash: true });

  await user.click(screen.getByRole('button', { name: t('commissionAdmin.correctLabel', { company: 'Fresh Lines' }) }));
  await user.type(screen.getByLabelText(t('commission.amount')), '50');
  await user.type(screen.getByLabelText(t('agency.reason')), 'Agreed rebate');
  await user.click(screen.getByRole('button', { name: t('agency.save') }));
  await waitFor(() => expect(find('post', '/commissions/adjustments')[0]?.body).toEqual({ operatorId: 'op1', amount: -50, reason: 'Agreed rebate' }));
  expect(find('post', '/commissions/adjustments')[0]!.headers['Idempotency-Key']).toBeTruthy();

  const label = { amount: formatMoney(400), company: 'Fresh Lines' };
  await user.click(screen.getByRole('button', { name: t('commissionAdmin.confirmLabel', label) }));
  expect(find('post', '/commissions/settlements/s1/confirm')).toHaveLength(0);
  await user.click(within(screen.getByRole('dialog', { name: t('commissionAdmin.confirmLabel', label) })).getByRole('button', { name: t('commissionAdmin.confirm') }));
  expect(await screen.findByText(t('commission.noSettlements'))).toBeInTheDocument();
});

test('a company that does not take a payment method online says so', async () => {
  startBackend({
    override: ({ method, url }) => (method === 'post' && url === `/bookings/${BOOKING}/payments`
      ? { status: 422, message: 'This agency does not accept MTN Mobile Money payments yet', errors: [{ field: 'method', message: 'No active merchant account', code: 'NO_MERCHANT_ACCOUNT' }] }
      : undefined),
  });
  const { user } = openApp('/bookings/BK-TEST1/pay');
  await user.click(await screen.findByRole('button', { name: t('pay.submit', { total: formatMoney(8000) }) }, SLOW));
  expect(await screen.findByText(t('apiError.METHOD_NOT_ACCEPTED'))).toBeInTheDocument();
});

test('agents cannot open payment accounts or commission', async () => {
  const { find } = backend('agent', () => undefined);
  for (const page of ['payment-accounts', 'commission']) {
    const { unmount } = openApp(`/operator/${page}`);
    await waitFor(() => expect(screen.queryByText(t('common.loading'))).toBeNull(), SLOW);
    unmount();
  }
  expect(find('get', '/payment-accounts')).toHaveLength(0);
  expect(find('get', '/commissions/balance')).toHaveLength(0);
});

test('the seat plan editor fills in a standard bus', async () => {
  const bus = {
    id: 'b1', name: 'Swift', type: 'vip', registrationNumber: 'LT 1', manufacturer: null, model: null,
    totalSeats: 1, bookableSeats: 1, bookableByClass: { standard: 1 }, amenities: [], images: [],
    status: 'active', statusReason: null, seatLayout: { rows: 6, columns: 6, aisleColumns: [3], seats: [] },
  };
  const { find } = backend('operator', (call, at) => {
    if (at === 'get /buses') return { data: [bus] };
    return call.url.startsWith('/buses/b1') ? { data: bus } : undefined;
  });
  const { user } = openApp('/operator/fleet');
  await user.click(await screen.findByRole('button', { name: t('layoutEditor.openLabel', { name: 'Swift' }) }, SLOW));
  await user.selectOptions(await screen.findByLabelText(t('layoutEditor.model')), '80_seater');
  expect(screen.getByText(t('layoutEditor.summary', { count: 80 }))).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: t('agency.save') }));
  await waitFor(() => expect(find('put', '/buses/b1/seat-layout')[0]?.body).toMatchObject({
    capacity: 80, rows: 16, columns: 6, aisleColumns: [3], aisleSeatRows: [],
  }));
});
