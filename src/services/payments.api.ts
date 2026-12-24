// /payments and /refunds. Paying for a booking is in bookings.api.ts.
import type { PaymentView, RefundView } from '../types/api.ts';
import { request, requestPage } from './api.ts';

const at = (id: string, rest = '') => `/payments/${encodeURIComponent(id)}${rest}`;

export const paymentsApi = {
  /** The dates are the days the payments were started. */
  list: (query: {
    booking?: string; reference?: string; dateFrom?: string; dateTo?: string; page?: number;
    limit?: number;
  } = {}) =>
    requestPage<PaymentView>('/payments', { query }),
  get: (id: string) => request<PaymentView>('GET', at(id)),
  /** Asks the payment provider for the latest status. */
  verify: (id: string) => request<PaymentView>('POST', at(id, '/verify')),
  /** Works only while the backend uses pretend payment providers. */
  simulate: (id: string, outcome: 'successful' | 'failed') =>
    request<PaymentView>('POST', at(id, '/simulate'), { body: { outcome } }),
  listRefunds: (query: {
    booking?: string; status?: string; page?: number; limit?: number;
  } = {}) =>
    requestPage<RefundView>('/refunds', { query }),
  /** The cash was handed back to the customer. */
  completeRefund: (id: string) =>
    request<RefundView>('POST', `/refunds/${encodeURIComponent(id)}/complete`, { body: {} }),
};
