// /payments and /refunds. Paying for a booking is in bookings.api.ts.
import type { PaymentView, RefundView } from '../types/api.ts';
import { request, requestPage } from './api.ts';

const at = (id: string, rest = '') => `/payments/${encodeURIComponent(id)}${rest}`;

export const paymentsApi = {
  list: (query: { booking?: string; reference?: string; page?: number; limit?: number } = {}) =>
    requestPage<PaymentView>('/payments', { query }),
  get: (id: string) => request<PaymentView>('GET', at(id)),
  /** Asks the payment provider for the latest status. */
  verify: (id: string) => request<PaymentView>('POST', at(id, '/verify')),
  /** Works only while the backend uses pretend payment providers. */
  simulate: (id: string, outcome: 'successful' | 'failed') =>
    request<PaymentView>('POST', at(id, '/simulate'), { body: { outcome } }),
  listRefunds: (query: { booking?: string; page?: number; limit?: number } = {}) =>
    requestPage<RefundView>('/refunds', { query }),
};
