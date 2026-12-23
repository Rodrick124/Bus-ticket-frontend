// /tickets: checking and boarding, for staff. `code` is the scanned QR code or the ticket number.
import type { TicketCheckView, TicketView } from '../types/api.ts';
import { request } from './api.ts';

export const ticketsApi = {
  /** Changes nothing. Always answers, also for a code that is not a ticket. */
  verify: (input: { code: string; tripId?: string }) =>
    request<TicketCheckView>('POST', '/tickets/verify', { body: input }),
  board: (input: { code: string; tripId: string }, key: string) =>
    request<{ boardedSeats: string[]; remainingSeats: number; ticket: TicketView }>(
      'POST', '/tickets/board', { body: input, headers: { 'Idempotency-Key': key } },
    ),
};
