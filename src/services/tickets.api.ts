// /tickets: checking and boarding, for staff. `code` is the scanned QR code or the ticket number.
import type { TicketCheckView, TicketView } from '../types/api.ts';
import { request, requestPage } from './api.ts';

export const ticketsApi = {
  list: (query: { trip?: string; booking?: string; page?: number; limit?: number }) =>
    requestPage<TicketView>('/tickets', { query }),
  /** Changes nothing. Always answers, also for a code that is not a ticket. */
  verify: (input: { code: string; tripId?: string }) =>
    request<TicketCheckView>('POST', '/tickets/verify', { body: input }),
  board: (input: { code: string; tripId: string }, key: string) =>
    request<{ boardedSeats: string[]; remainingSeats: number; ticket: TicketView }>(
      'POST', '/tickets/board', { body: input, headers: { 'Idempotency-Key': key } },
    ),
};
