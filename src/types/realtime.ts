// What the backend sends over Socket.IO, as its docs/realtime.md describes.
import type { ServerNotification } from './api.ts';
import type { IsoTime } from './domain.ts';

export interface SeatsChanged {
  tripId: string;
  seatVersion: number;
  changes: { type: string; seats: string[] }[];
  at: IsoTime;
}

export interface TripUpdated {
  tripId: string;
  change: string;
  status: string;
  reason: string | null;
  delayMinutes: number;
  departureAt: IsoTime;
  expectedDepartureAt: IsoTime;
  seatVersion: number;
  at: IsoTime;
}

export interface BookingUpdated {
  bookingId: string;
  reference: string;
  tripId: string;
  status: string;
  paymentStatus: string;
  paymentDeadline: IsoTime | null;
  seats: string[];
  totalAmount: number;
  refundedAmount: number;
  currency: string;
  at: IsoTime;
}

/** Something an administrator should look at. */
export interface AdminAlert {
  kind: 'job_failed' | 'refund_failed';
  message: string;
  data: Record<string, unknown>;
  at: IsoTime;
}

export interface RealtimeMessages {
  'seats:changed': SeatsChanged;
  'trip:updated': TripUpdated;
  'booking:updated': BookingUpdated;
  'notification:new': ServerNotification;
  alert: AdminAlert;
}

export type RealtimeEvent =
  | { [Type in keyof RealtimeMessages]: { type: Type; data: RealtimeMessages[Type] } }[keyof RealtimeMessages]
  /** The connection is back. Events may have been missed, so ask the API again. */
  | { type: 'resync' }
  /** The demo's data changed in another tab. */
  | { type: 'changed' };

/** Which events make a page load its data again, and the rooms they arrive in. */
export interface LiveUpdates {
  events: (keyof RealtimeMessages)[];
  rooms?: string[] | ((data: any) => string[]);
}
