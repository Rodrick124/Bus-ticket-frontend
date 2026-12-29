// The platform's rules, as the backend keeps them. Only super admins see and change them.
import type { IsoTime } from './domain.ts';

export interface RefundStep {
  /** Applies when cancelling at least this long before boarding. */
  hoursBefore: number;
  percent: number;
}
export interface BookingRules {
  paymentWindowMinutes: number;
  seatHoldMinutes: number;
  cancelCutoffHours: number;
  reminderHours: number;
  /** What one passenger can have waiting for payment at once. The counter is not limited. */
  maxUnpaidBookings: number;
  maxUnpaidSeats: number;
  /** Longest notice first. */
  refundSteps: RefundStep[];
}
export interface SecurityRules {
  maxFailedSignIns: number;
  lockMinutes: number;
  sessionDays: number;
}
export type RuleLimit = 'paymentWindowMinutes' | 'seatHoldMinutes' | 'cancelCutoffHours'
  | 'reminderHours' | 'maxUnpaidBookings' | 'maxUnpaidSeats' | 'refundHours' | 'refundSteps' | keyof SecurityRules;

export interface PlatformRules {
  bookings: BookingRules;
  security: SecurityRules;
  /** What applies until a super admin saves something else. */
  defaults: { bookings: BookingRules; security: SecurityRules };
  /** [smallest, largest]. */
  limits: Record<RuleLimit, [number, number]>;
  /** Sent back with a change, so nobody overwrites one they have not seen. */
  version: number;
  updatedAt: IsoTime | null;
  updatedBy: string | null;
}
