// /bookings: passengers see their own, and staff see their operator's.
import type {
  BookingView, NewBookingInput, OnlinePaymentMethod, PaymentView, TicketView,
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
  list: (query: { page?: number; limit?: number; sort?: string } = {}) =>
    requestPage<BookingView>('/bookings', { query }),
  get: (id: string) => request<BookingView>('GET', at(id)),
  getByReference: (reference: string) =>
    request<BookingView>('GET', at('reference', `/${encodeURIComponent(reference)}`)),
  cancel: (id: string) => request<BookingView>('PATCH', at(id, '/cancel'), { body: {} }),
  ticket: (id: string) => request<TicketView>('GET', at(id, '/ticket')),
  pay: (id: string, input: { method: OnlinePaymentMethod; payerPhone?: string }, key: string) =>
    request<PaymentView>('POST', at(id, '/payments'), {
      body: input, headers: { 'Idempotency-Key': key },
    }),
};
