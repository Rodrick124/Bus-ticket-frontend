// /bookings: passengers see their own, and staff see their operator's.
import type {
  BookingQuery, BookingView, NewBookingInput, OnlinePaymentMethod, PaymentView, RefundView,
  TicketView,
} from '../types/api.ts';
import { request, requestPage } from './api.ts';
import { lockHeader } from './seatLocks.api.ts';

const at = (id: string, rest = '') => `/bookings/${encodeURIComponent(id)}${rest}`;

export const bookingsApi = {
  /** Sending the same key again returns the first booking instead of making another. */
  create: (input: NewBookingInput, lockToken: string, key: string) =>
    request<BookingView>('POST', '/bookings', {
      body: input, headers: { ...lockHeader(lockToken), 'Idempotency-Key': key },
    }),
  list: (query: BookingQuery = {}) =>
    requestPage<BookingView>('/bookings', { query }),
  get: (id: string) => request<BookingView>('GET', at(id)),
  getByReference: (reference: string) =>
    request<BookingView>('GET', at('reference', `/${encodeURIComponent(reference)}`)),
  /** Names and contact details. The seats can't change. */
  update: (id: string, input: Partial<Pick<NewBookingInput, 'passengers' | 'contact'>>) =>
    request<BookingView>('PATCH', at(id), { body: input }),
  /** Records that the customer paid cash. */
  confirm: (id: string) =>
    request<BookingView>('POST', at(id, '/confirm'), { body: { paymentMethod: 'cash' } }),
  cancel: (id: string, reason?: string) =>
    request<BookingView & { refund?: RefundView | null }>('PATCH', at(id, '/cancel'), { body: { reason } }),
  ticket: (id: string) => request<TicketView>('GET', at(id, '/ticket')),
  pay: (id: string, input: { method: OnlinePaymentMethod; payerPhone?: string }, key: string) =>
    request<PaymentView>('POST', at(id, '/payments'), {
      body: input, headers: { 'Idempotency-Key': key },
    }),
};
