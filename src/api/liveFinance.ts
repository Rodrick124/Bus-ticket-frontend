// Payment accounts and commission, served by the backend. The demo has neither.
import { toUtc } from '../domain/time.ts';
import { analyticsApi } from '../services/analytics.api.ts';
import { commissionsApi } from '../services/commissions.api.ts';
import { operatorsApi } from '../services/operators.api.ts';
import { paymentAccountsApi } from '../services/paymentAccounts.api.ts';
import type { LocalDate } from '../types/domain.ts';
import {
  type AccountState, type AdminCommission, type EntryKind, type OwnCommission, type PaymentAccount,
  type PaymentAccountForm, type PaymentAccountView, type SettlementForm, type SettlementStatus,
  type Statement, type StatementView,
} from '../types/finance.ts';
import {
  everyPage, PAGE, renamingFields, type FieldRule,
} from './liveHelpers.ts';

// ---- Payment accounts ----

function stateOf({ status, verificationStatus }: PaymentAccountView): AccountState {
  if (status !== 'inactive') return status;
  if (verificationStatus === 'verified') return 'ready';
  return verificationStatus === 'rejected' ? 'refused' : 'checking';
}

const toAccount = (view: PaymentAccountView): PaymentAccount => ({
  id: view.id,
  operatorId: view.operatorId,
  provider: view.provider,
  isTest: view.environment === 'sandbox',
  merchantId: view.merchantId,
  callbackUrl: view.webhook.callbackUrl,
  state: stateOf(view),
  reason: view.rejectionReason ?? view.suspensionReason ?? '',
  canEdit: view.activatedAt === null,
  createdAt: view.createdAt,
});

const accountFields: Record<string, FieldRule> = { merchantId: ['merchantId', 'merchantId'] };
const reasonFields: Record<string, FieldRule> = { reason: ['reason', 'reason'] };

/** Newest first. */
export async function listPaymentAccounts(): Promise<PaymentAccount[]> {
  return (await everyPage((query) => paymentAccountsApi.list(query))).map(toAccount);
}

export async function savePaymentAccount(form: PaymentAccountForm, id = '') {
  const merchantId = form.merchantId.trim();
  const credentials = Object.fromEntries(
    Object.entries(form.credentials).map(([name, value]) => [name, value.trim()]),
  );
  const isEmpty = Object.values(credentials).every((value) => !value);
  const work = id
    ? paymentAccountsApi.update(id, { merchantId, ...(!isEmpty && { credentials }) })
    : paymentAccountsApi.create({ provider: form.provider, merchantId, credentials });
  return toAccount(await renamingFields(work, accountFields));
}

/** For administrators, with the name of each account's company. */
export async function listAccountsToReview() {
  const [accounts, operators] = await Promise.all([
    listPaymentAccounts(), everyPage((query) => operatorsApi.list(query)),
  ]);
  const names = new Map(operators.map(({ id, name }) => [id, name]));
  return accounts.map((account) => ({ ...account, company: names.get(account.operatorId) ?? '' }));
}

/** The backend signs in to the provider with the account's details before accepting it. */
export const verifyPaymentAccount = async (id: string) =>
  toAccount(await paymentAccountsApi.verify(id));
export const activatePaymentAccount = async (id: string) =>
  toAccount(await paymentAccountsApi.activate(id));
export const rejectPaymentAccount = async (id: string, reason: string) =>
  toAccount(await renamingFields(paymentAccountsApi.reject(id, reason.trim()), reasonFields));
export const suspendPaymentAccount = async (id: string, reason: string) =>
  toAccount(await renamingFields(paymentAccountsApi.suspend(id, reason.trim()), reasonFields));

// ---- Commission: a company's own ----

export async function getOwnCommission(): Promise<OwnCommission> {
  const [{ awaitingConfirmation, operatorId, ...totals }, { effective }, settlements] = await Promise.all([
    commissionsApi.balance(),
    commissionsApi.ownRate(),
    commissionsApi.listSettlements({ limit: PAGE }),
  ]);
  return {
    ...totals,
    rate: effective.rate,
    includeCash: effective.includeCash,
    awaiting: awaitingConfirmation.amount,
    settlements: settlements.items,
  };
}

function kindOf({ type, refundId }: StatementView['entries'][number]): EntryKind {
  if (type === 'commission' || type === 'settlement') return type;
  return refundId ? 'refund' : 'correction';
}

/** At most 366 days. */
export async function getCommissionStatement(from: LocalDate, to: LocalDate): Promise<Statement> {
  const { operator, entries, ...statement } = await renamingFields(
    commissionsApi.statement({ dateFrom: from, dateTo: to }),
    { dateFrom: ['from', 'dateRange'], dateTo: ['to', 'dateRange'] },
  );
  return {
    ...statement,
    company: operator.name,
    entries: entries.map((entry) => ({
      id: entry.id,
      kind: kindOf(entry),
      amount: entry.amount,
      balance: entry.balance,
      note: entry.note ?? '',
      at: entry.createdAt,
    })),
  };
}

/** Says that commission was paid. It counts once an administrator confirms it. */
export async function submitSettlement(form: SettlementForm) {
  return renamingFields(commissionsApi.submitSettlement({
    amount: Number(form.amount),
    method: form.method,
    externalReference: form.receipt.trim(),
    // The start of the day, so today is never in the future.
    paidAt: toUtc(form.paidOn, '00:00'),
  }), {
    amount: ['amount', 'wholeAmount'],
    externalReference: (status) => ['receipt', status === 409 ? 'transferUsed' : 'transferReference'],
    paidAt: ['paidOn', 'paidOn'],
  });
}

// ---- Commission: administrators ----

export async function getAdminCommission(status: SettlementStatus): Promise<AdminCommission> {
  const [balance, rates, report, operators, settlements] = await Promise.all([
    commissionsApi.balance(),
    commissionsApi.rates(),
    analyticsApi.commissionReport(),
    everyPage((query) => operatorsApi.list(query)),
    everyPage((query) => commissionsApi.listSettlements({ ...query, status })),
  ]);
  const { awaitingConfirmation, operatorId, ...totals } = balance;
  const names = new Map(operators.map(({ id, name }) => [id, name]));
  const ownRates = new Map(rates.agencies.map((item) => [item.operatorId, item.rate]));
  const owed = new Map(report.rows.map((row) => [row.operatorId, row.outstanding]));
  return {
    totals,
    platformRate: rates.platform.configured ? rates.platform.rate : null,
    includeCash: rates.platform.includeCash,
    companies: operators
      .filter((operator) => operator.status !== 'pending' && operator.status !== 'rejected')
      .map(({ id, name }) => ({
        id, name, outstanding: owed.get(id) ?? 0, ownRate: ownRates.get(id) ?? null,
      }))
      .sort((a, b) => b.outstanding - a.outstanding || a.name.localeCompare(b.name)),
    settlements: settlements.map((item) => ({ ...item, company: names.get(item.operatorId) ?? '' })),
  };
}

const rateFields: Record<string, FieldRule> = { rate: ['rate', 'rate'] };

/** One company's own rate, for payments started from now on. */
export async function saveCommissionRate(operatorId: string, rate: number) {
  await renamingFields(commissionsApi.setOwnRate(operatorId, rate), rateFields);
}

/** The rate for companies without their own, and whether any company's cash sales carry commission. */
export async function savePlatformCommission(rate: number, includeCash: boolean) {
  await renamingFields(commissionsApi.setPlatformRate(rate, includeCash), rateFields);
}

export async function removeCommissionRate(operatorId: string) {
  await commissionsApi.removeOwnRate(operatorId);
}

export async function confirmSettlement(id: string) {
  await commissionsApi.confirmSettlement(id);
}

export async function rejectSettlement(id: string, reason: string) {
  await renamingFields(commissionsApi.rejectSettlement(id, reason.trim()), reasonFields);
}

/** `amount` is negative when the company owes less. */
export async function adjustCommission(
  { operatorId, amount, reason }: { operatorId: string; amount: number; reason: string },
  key: string,
) {
  await renamingFields(
    commissionsApi.adjust({ operatorId, amount, reason: reason.trim() }, key),
    { ...reasonFields, amount: ['amount', 'correction'] },
  );
}
