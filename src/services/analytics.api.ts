// The staff dashboards and the operator's reports. Dates are days in Cameroon.
import type {
  AgentDashboardView, OperatorDashboardView, ReportQuery, ReportRows, ReportView,
} from '../types/api.ts';
import { request } from './api.ts';

export const analyticsApi = {
  /** Operator staff can ask too, about their own counter work. */
  agentDashboard: (date?: string) =>
    request<AgentDashboardView>('GET', '/agent/dashboard', { query: { date } }),
  /** Without dates, the last 30 days. */
  operatorDashboard: (query: { dateFrom?: string; dateTo?: string } = {}) =>
    request<OperatorDashboardView>('GET', '/operator/dashboard', { query }),
  report: <Name extends keyof ReportRows>(name: Name, query: ReportQuery) =>
    request<ReportView<Name>>('GET', `/reports/${name}`, { query }),
};
