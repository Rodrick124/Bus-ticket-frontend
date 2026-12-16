// /audit-logs: who did what, for administrators.
import type { AuditLogEntry, AuditQuery } from '../types/api.ts';
import { requestPage } from './api.ts';

export const auditApi = {
  list: (query: AuditQuery = {}, signal?: AbortSignal) =>
    requestPage<AuditLogEntry>('/audit-logs', { query, signal }),
};
