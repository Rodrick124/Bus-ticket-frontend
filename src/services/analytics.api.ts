// The staff dashboards and the operator's reports. Dates are days in Cameroon.
import type {
  AdminDashboardView, AgentDashboardView, OperatorDashboardView, ReportQuery, ReportRows, ReportView,
} from '../types/api.ts';
import { request } from './api.ts';

export const analyticsApi = {
  /** Operator staff can ask too, about their own counter work. */
  agentDashboard: (date?: string) =>
    request<AgentDashboardView>('GET', '/agent/dashboard', { query: { date } }),
  /** Without dates, the last 30 days. */
  operatorDashboard: (query: { dateFrom?: string; dateTo?: string; operator?: string } = {}) =>
    request<OperatorDashboardView>('GET', '/operator/dashboard', { query }),
  /** For administrators, about the last 30 days. */
  adminDashboard: () => request<AdminDashboardView>('GET', '/admin/dashboard'),
  /** For administrators: every company with commission, and what it owes now. */
  commissionReport: () =>
    request<{ rows: { operatorId: string; outstanding: number }[] }>('GET', '/reports/commissions'),
  report: <Name extends keyof ReportRows>(name: Name, query: ReportQuery) =>
    request<ReportView<Name>>('GET', `/reports/${name}`, { query }),
};
