// /payments and /refunds. Paying for a booking is in bookings.api.ts.
import type {
  PaymentQuery, PaymentView, RefundQuery, RefundView,
} from '../types/api.ts';
import { request, requestPage } from './api.ts';

const at = (id: string, rest = '') => `/payments/${encodeURIComponent(id)}${rest}`;

export const paymentsApi = {
  list: (query: PaymentQuery = {}) => requestPage<PaymentView>('/payments', { query }),
  get: (id: string) => request<PaymentView>('GET', at(id)),
  /** Asks the payment provider for the latest status. */
  verify: (id: string) => request<PaymentView>('POST', at(id, '/verify')),
  /** Works only while the backend uses pretend payment providers. */
  simulate: (id: string, outcome: 'successful' | 'failed') =>
    request<PaymentView>('POST', at(id, '/simulate'), { body: { outcome } }),
  /** Gives back part of a payment, or all of it. Without a cancelled booking, the seats stay sold. */
  refund: (id: string, input: { amount: number; note: string }) =>
    request<RefundView>('POST', at(id, '/refunds'), { body: input }),
  listRefunds: (query: RefundQuery = {}) => requestPage<RefundView>('/refunds', { query }),
  getRefund: (id: string) => request<RefundView>('GET', `/refunds/${encodeURIComponent(id)}`),
  /** The money was handed back to the customer. */
  completeRefund: (id: string) =>
    request<RefundView>('POST', `/refunds/${encodeURIComponent(id)}/complete`, { body: {} }),
  /** Asks the payment provider again after it refused. */
  retryRefund: (id: string) =>
    request<RefundView>('POST', `/refunds/${encodeURIComponent(id)}/retry`),
};
