// /payment-accounts: the merchant accounts companies are paid into, and their review.
import type {
  PaymentAccountInput, PaymentAccountQuery, PaymentAccountView,
} from '../types/finance.ts';
import { request, requestPage } from './api.ts';

const at = (id: string, rest = '') => `/payment-accounts/${encodeURIComponent(id)}${rest}`;

export const paymentAccountsApi = {
  /** Operator staff get their own company's; administrators all of them. */
  list: (query: PaymentAccountQuery = {}) =>
    requestPage<PaymentAccountView>('/payment-accounts', { query }),
  create: (input: PaymentAccountInput) =>
    request<PaymentAccountView>('POST', '/payment-accounts', { body: input }),
  /** Only until the account is first activated. */
  update: (id: string, input: Partial<Omit<PaymentAccountInput, 'provider'>>) =>
    request<PaymentAccountView>('PATCH', at(id), { body: input }),
  verify: (id: string) => request<PaymentAccountView>('POST', at(id, '/verify')),
  reject: (id: string, reason: string) =>
    request<PaymentAccountView>('POST', at(id, '/reject'), { body: { reason } }),
  activate: (id: string) => request<PaymentAccountView>('POST', at(id, '/activate')),
  suspend: (id: string, reason: string) =>
    request<PaymentAccountView>('POST', at(id, '/suspend'), { body: { reason } }),
};
