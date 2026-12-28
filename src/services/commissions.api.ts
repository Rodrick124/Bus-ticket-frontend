// /commissions: what companies owe the platform. Dates are days in Cameroon.
import type { ListQuery } from '../types/api.ts';
import type {
  CommissionBalanceView, OwnRateView, RatesView, SettlementMethod, SettlementStatus,
  SettlementView, StatementView,
} from '../types/finance.ts';
import { request, requestPage } from './api.ts';

const settlement = (id: string, rest = '') =>
  `/commissions/settlements/${encodeURIComponent(id)}${rest}`;
const ownRate = (operatorId: string) =>
  `/commissions/rates/operators/${encodeURIComponent(operatorId)}`;

export const commissionsApi = {
  /** Operator staff: their company. Administrators: one company, or all together. */
  balance: (query: { operator?: string } = {}) =>
    request<CommissionBalanceView>('GET', '/commissions/balance', { query }),
  statement: (query: { dateFrom: string; dateTo: string; operator?: string }) =>
    request<StatementView>('GET', '/commissions/statement', { query }),
  ownRate: () => request<OwnRateView>('GET', '/commissions/rates'),

  listSettlements: (query: ListQuery & { status?: SettlementStatus } = {}) =>
    requestPage<SettlementView>('/commissions/settlements', { query }),
  submitSettlement: (input: {
    amount: number; method: SettlementMethod; externalReference: string; paidAt: string;
  }) => request<SettlementView>('POST', '/commissions/settlements', { body: input }),

  // For administrators:
  rates: () => request<RatesView>('GET', '/commissions/rates'),
  /** `includeCash`: whether cash taken at the counter carries commission, for every company. */
  setPlatformRate: (rate: number, includeCash: boolean) =>
    request<RatesView>('PUT', '/commissions/rates/platform', { body: { rate, includeCash } }),
  setOwnRate: (operatorId: string, rate: number) =>
    request<RatesView>('PUT', ownRate(operatorId), { body: { rate } }),
  removeOwnRate: (operatorId: string) => request<RatesView>('DELETE', ownRate(operatorId)),
  confirmSettlement: (id: string) => request<SettlementView>('POST', settlement(id, '/confirm')),
  rejectSettlement: (id: string, reason: string) =>
    request<SettlementView>('POST', settlement(id, '/reject'), { body: { reason } }),
  /** The key makes a repeated request count once. */
  adjust: (input: { operatorId: string; amount: number; reason: string }, key: string) =>
    request<unknown>('POST', '/commissions/adjustments', {
      body: input, headers: { 'Idempotency-Key': key },
    }),
};
