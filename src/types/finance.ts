// Payment accounts and commission: what the backend sends (…View), and what the pages work with.
import type { ListQuery } from './api.ts';
import type { IsoTime, LocalDate } from './domain.ts';

/** Card payments have no provider yet, so companies can't register one. */
export const ACCOUNT_PROVIDERS = ['mtn_momo', 'orange_money'] as const;
export type AccountProvider = (typeof ACCOUNT_PROVIDERS)[number];

/** What each provider gives a company. The backend keeps these and never sends them back. */
export const ACCOUNT_CREDENTIALS = {
  mtn_momo: ['subscriptionKey', 'apiUser', 'apiKey'],
  orange_money: ['clientId', 'clientSecret', 'merchantKey'],
} as const satisfies Record<AccountProvider, readonly string[]>;

export type VerificationStatus = 'pending' | 'verified' | 'rejected';
export type AccountUse = 'inactive' | 'active' | 'suspended' | 'replaced';

export interface PaymentAccountView {
  id: string;
  operatorId: string;
  provider: AccountProvider | 'card';
  environment: 'sandbox' | 'production';
  merchantId: string;
  webhook: { route: 'shared' | 'account'; callbackUrl: string };
  verificationStatus: VerificationStatus;
  rejectionReason: string | null;
  status: AccountUse;
  activatedAt: IsoTime | null;
  suspensionReason: string | null;
  createdAt: IsoTime;
}

export interface PaymentAccountInput {
  provider: AccountProvider;
  merchantId: string;
  credentials: Record<string, string>;
}

export interface PaymentAccountQuery extends ListQuery {
  operator?: string;
  status?: AccountUse;
  verificationStatus?: VerificationStatus;
}

/** One word for the two statuses the backend keeps. */
export const ACCOUNT_STATES = [
  'checking', 'refused', 'ready', 'active', 'suspended', 'replaced',
] as const;
export type AccountState = (typeof ACCOUNT_STATES)[number];

export interface PaymentAccount {
  id: string;
  operatorId: string;
  provider: PaymentAccountView['provider'];
  isTest: boolean;
  merchantId: string;
  callbackUrl: string;
  state: AccountState;
  /** Why it was refused or suspended. */
  reason: string;
  /** Only until it is first used for payments. */
  canEdit: boolean;
  createdAt: IsoTime;
}

export interface PaymentAccountForm {
  provider: AccountProvider;
  merchantId: string;
  /** Empty when editing keeps the ones the backend has. */
  credentials: Record<string, string>;
}

// ---- Commission ----

/** Amounts in whole francs. Refund adjustments are negative. */
export interface CommissionTotals {
  charged: number;
  refundAdjustments: number;
  otherAdjustments: number;
  settled: number;
  /** Still owed; negative is a credit. */
  outstanding: number;
}

export interface CommissionBalanceView extends CommissionTotals {
  operatorId: string | null;
  awaitingConfirmation: { count: number; amount: number };
}

export type LedgerType = 'commission' | 'reversal' | 'adjustment' | 'settlement';

export interface StatementView extends Omit<CommissionTotals, 'outstanding'> {
  operator: { id: string; name: string };
  dateFrom: LocalDate;
  dateTo: LocalDate;
  openingBalance: number;
  closingBalance: number;
  entries: {
    id: string;
    type: LedgerType;
    amount: number;
    balance: number;
    bookingId: string | null;
    refundId: string | null;
    note: string | null;
    createdAt: IsoTime;
  }[];
}

/** What happened, in words the pages can translate. */
export type EntryKind = 'commission' | 'refund' | 'correction' | 'settlement';

export interface StatementEntry {
  id: string;
  kind: EntryKind;
  amount: number;
  balance: number;
  /** A settlement's reference, or why an administrator corrected the balance. */
  note: string;
  at: IsoTime;
}

export interface Statement extends Omit<StatementView, 'entries' | 'operator'> {
  company: string;
  entries: StatementEntry[];
}

export const SETTLEMENT_METHODS = ['bank_transfer', 'mtn_momo', 'orange_money', 'cash'] as const;
export type SettlementMethod = (typeof SETTLEMENT_METHODS)[number];
export const SETTLEMENT_STATUSES = ['submitted', 'confirmed', 'rejected'] as const;
export type SettlementStatus = (typeof SETTLEMENT_STATUSES)[number];

export interface SettlementView {
  id: string;
  reference: string;
  operatorId: string;
  amount: number;
  method: SettlementMethod;
  externalReference: string;
  paidAt: IsoTime;
  note: string | null;
  status: SettlementStatus;
  rejectionReason: string | null;
  createdAt: IsoTime;
}

export interface SettlementForm {
  amount: string;
  method: SettlementMethod;
  receipt: string;
  paidOn: LocalDate;
}

/** Operator staff get `effective`; administrators get the other two. */
export interface OwnRateView {
  effective: { rate: number; source: 'platform' | 'agency'; includeCash: boolean };
}
export interface RatesView {
  platform: { configured: boolean; rate: number; includeCash: boolean };
  agencies: { operatorId: string; rate: number }[];
}

export interface OwnCommission extends CommissionTotals {
  rate: number;
  /** Whether cash sales carry commission too. */
  includeCash: boolean;
  awaiting: number;
  settlements: SettlementView[];
}

export interface AdminCommission {
  totals: CommissionTotals;
  /** Null until an administrator sets one; no commission is charged before. */
  platformRate: number | null;
  /** Whether cash sales carry commission too, for every company. */
  includeCash: boolean;
  companies: { id: string; name: string; outstanding: number; ownRate: number | null }[];
  settlements: (SettlementView & { company: string })[];
}
