// What the admin and super admin pages work with. The demo (src/api/admin.js) and the backend
// (src/api/live.ts) both return these shapes.
import type {
  IsoTime, LocalDate, PaymentMethod, Role,
} from './domain.ts';
import type { StaffRefund } from './operations.ts';
import type { Company, CompanyStatus } from './operator.ts';

/** A company in the admin's list: an application, or an operator that sells tickets. */
export interface OperatorSummary {
  id: string;
  name: string;
  status: CompanyStatus;
  city: string;
  email: string;
  phone: string;
  submittedAt: IsoTime | null;
  /** Unknown when the list does not say. */
  documents: number | null;
}

export interface OperatorPerson {
  id: string;
  name: string;
  email: string;
  phone: string;
}

/** Everything an admin checks before deciding on an application. */
export interface OperatorReview extends Omit<Company, 'isOwner'> {
  owner: OperatorPerson | null;
  staff: (OperatorPerson & { isOwner: boolean; active: boolean })[];
  stations: { id: string; name: string; code: string; city: string; active: boolean }[];
  agents: { id: string; name: string; station: string | null; active: boolean }[];
  /**
   * INTEGRATION PLACEHOLDER: the demo's payment instructions, which admins edit. The backend has
   * no such field.
   */
  paymentInstructions: { en: string; fr: string } | null;
}

export type AccountStatus = 'active' | 'suspended' | 'deactivated';

/** The roles an admin can give. Operator staff and agents are made by their company. */
export const ASSIGNABLE_ROLES = ['passenger', 'admin', 'super_admin'] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
  status: AccountStatus;
  operatorId: string | null;
  operatorName: string | null;
  emailVerified: boolean;
  phoneVerified: boolean;
  lastLoginAt: IsoTime | null;
  createdAt: IsoTime | null;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageCount: number;
}

export const ADMIN_PAGE_SIZE = 20;

export interface UserFilters {
  page: number;
  role?: Role | '';
  status?: AccountStatus | '';
  search?: string;
}

/** A new account made by an admin. It gets an email to choose its password. */
export interface AddCompanyForm {
  companyName: string;
  companyEmail: string;
  companyPhone: string;
  city: string;
  registrationNumber: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
}

export interface LoginForm {
  name: string;
  email: string;
  phone: string;
  role: 'operator' | 'agent' | 'admin' | 'super_admin';
  /** For operator staff and agents. */
  operatorId: string;
}

export interface AuditEntry {
  id: string;
  at: IsoTime;
  actorName: string;
  actorRole: Role | null;
  action: string;
  /** What was changed, in words or as `Type id`. */
  target: string;
  /** Extra facts, such as a reason. */
  details: string;
}

export interface AuditFilters {
  page: number;
  action?: string;
  from?: LocalDate | '';
  to?: LocalDate | '';
}

export const TEMPLATE_KEYS = ['bookingConfirmed', 'paymentReminder', 'tripCancelled'] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

/**
 * The demo's settings. Bookings still follow the rules in src/config.ts. The backend's are in
 * src/types/settings.ts.
 */
export interface PlatformSettings {
  rules: {
    serviceFeePercent: number;
    paymentDeadlineHours: number;
    cancellationCutoffHours: number;
    refundPercent: number;
    holdMinutes: number;
  };
  templates: Record<TemplateKey, { en: string; fr: string }>;
  security: {
    maxFailedSignIns: number;
    lockMinutes: number;
    sessionDays: number;
    adminPhoneCheck: boolean;
  };
  updatedAt: IsoTime | null;
  updatedBy: string | null;
}

export type SettingsSection = 'rules' | 'templates' | 'security';

/** [smallest, largest] for each number setting. */
export const SETTING_LIMITS: Record<string, [number, number]> = {
  serviceFeePercent: [0, 20],
  paymentDeadlineHours: [1, 72],
  cancellationCutoffHours: [0, 72],
  refundPercent: [0, 100],
  holdMinutes: [5, 30],
  maxFailedSignIns: [3, 10],
  lockMinutes: [5, 120],
  sessionDays: [1, 30],
};

// ---- Payments and refunds of every company (with the backend only) ----

export const ADMIN_PAYMENT_STATES = [
  'successful', 'pending', 'failed', 'cancelled', 'partlyRefunded', 'refunded',
] as const;
export type AdminPaymentState = (typeof ADMIN_PAYMENT_STATES)[number];

/** `reference` is empty when the booking could not be loaded. */
interface ForBooking { reference: string; company: string; customer: string }

export interface AdminPayment {
  id: string;
  reference: string;
  amount: number;
  method: PaymentMethod | 'cash';
  state: AdminPaymentState;
  /** The number that was asked to pay. */
  phone: string;
  failure: string;
  /** The money came after the booking had ended, so it goes back. */
  isLate: boolean;
  createdAt: IsoTime;
  booking: ForBooking;
}

export interface PaymentSearch {
  reference: string;
  state: AdminPaymentState | '';
  method: PaymentMethod | 'cash' | '';
  company: string;
  from: string;
  to: string;
  page: number;
}

export interface AdminRefund extends StaffRefund {
  reference: string;
  method: PaymentMethod | 'cash';
  /** A code, such as `trip_cancelled`. */
  reason: string;
  createdAt: IsoTime;
  booking: ForBooking;
}

export const REFUND_VIEWS = ['payout', 'failed', 'underway', 'done', 'all'] as const;

export interface RefundSearch {
  state: (typeof REFUND_VIEWS)[number];
  company: string;
  page: number;
}
