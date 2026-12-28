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
  /** Longest notice first. */
  refundSteps: RefundStep[];
}
export interface SecurityRules {
  maxFailedSignIns: number;
  lockMinutes: number;
  sessionDays: number;
}
export type RuleLimit = 'paymentWindowMinutes' | 'seatHoldMinutes' | 'cancelCutoffHours'
  | 'reminderHours' | 'refundHours' | 'refundSteps' | keyof SecurityRules;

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
