// What the agent dashboard shows: the agent's own record, ticket checks and daily sales.
import type { IsoTime, LocalDate } from './domain.ts';

/** The signed-in agent, from GET /agents/me. */
export interface MyAgent {
  employeeId: string;
  status: 'active' | 'inactive';
  operatorName: string;
  station: { id: string; name: string; code: string; city: string } | null;
}

/**
 * The backend's answers to a ticket check (tickets.service.ts). Only `ok` can board; `too_early`
 * is a genuine ticket whose boarding has not opened.
 */
export const CHECK_RESULTS = [
  'ok', 'invalid_code', 'invalid_signature', 'not_found', 'superseded', 'cancelled', 'refunded',
  'expired', 'used', 'booking_not_valid', 'wrong_trip', 'trip_cancelled', 'trip_departed',
  'too_late', 'too_early',
] as const;

export type CheckResult = (typeof CHECK_RESULTS)[number];

export interface CheckedTicket {
  reference: string;
  /** The backend's tickets have a number of their own. */
  number?: string;
  status: 'reserved' | 'paid' | 'cancelled' | 'expired';
  passenger: string;
  passengers: { seat: string; name: string }[];
  trip: {
    id: string;
    from: { name: string };
    to: { name: string };
    departure: IsoTime;
    agencyName: string;
    travelClass?: string;
  };
  seats: string[];
  paid: boolean;
  paymentMethod: CounterMethod | 'card' | null;
  total: number;
  boarded: boolean;
  boardedAt: IsoTime | null;
}

export interface TicketCheck {
  valid: boolean;
  canBoard: boolean;
  result: CheckResult;
  /** When boarding opens, for a ticket checked too early. Only the demo says. */
  opensAt: IsoTime | null;
  /** Missing when the code is not one of the company's tickets. */
  ticket: CheckedTicket | null;
  /** Only in the answer to boarding: whether this request boarded the passengers. */
  boardedNow?: boolean;
}

/** How customers pay at the counter. */
export type CounterMethod = 'cash' | 'mtn' | 'orange';

export interface Sale {
  reference: string;
  at: IsoTime;
  passenger: string;
  from: string;
  to: string;
  departure: IsoTime;
  seats: number;
  amount: number;
  method: CounterMethod | 'card';
  receipt: string;
}

/** What one person, or the whole company, sold on one day. */
export interface SalesDay {
  date: LocalDate;
  /** Bookings they made, paid or not. */
  bookings: number;
  seats: number;
  cash: number;
  /** Mobile money and cards. */
  digital: number;
  total: number;
  /** Cash paid back to customers. Only the backend says. */
  refunds?: number;
  transactions: Sale[];
}
