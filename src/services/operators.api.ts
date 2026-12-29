// /operators: the public list, applications, the operator's company profile and staff, and review
// by administrators.
import type {
  AddOperatorInput, ApplyOperatorInput, OperatorDocumentType, OperatorQuery, OperatorView, PublicUser, StaffInput,
} from '../types/api.ts';
import {
  request, requestBlob, requestPage, upload,
} from './api.ts';

const at = (id: string, rest = '') => `/operators/${encodeURIComponent(id)}${rest}`;

export const operatorsApi = {
  /** Visitors see approved operators; administrators see all of them. */
  list: (query: OperatorQuery = {}, signal?: AbortSignal) =>
    requestPage<OperatorView>('/operators', { query, signal }),

  /** A passenger applies to become an operator. */
  apply: (input: ApplyOperatorInput) => request<OperatorView>('POST', '/operators', { body: input }),

  /** An administrator adds a company that needs no application, and its owner. */
  add: (input: AddOperatorInput) =>
    request<OperatorView>('POST', '/admin/operators', { body: input }),

  getMine: (signal?: AbortSignal) => request<OperatorView>('GET', '/operators/me', { signal }),

  get: (id: string, signal?: AbortSignal) => request<OperatorView>('GET', at(id), { signal }),

  update: (id: string, input: Partial<ApplyOperatorInput>) =>
    request<OperatorView>('PATCH', at(id), { body: input }),

  uploadLogo: (id: string, file: Blob) => upload<OperatorView>('PUT', at(id, '/logo'), 'logo', file),

  uploadDocument: (id: string, type: OperatorDocumentType, file: Blob) =>
    upload<OperatorView>('POST', at(id, '/documents'), 'file', file, { type }),

  downloadDocument: (id: string, docId: string) =>
    requestBlob(at(id, `/documents/${encodeURIComponent(docId)}/file`)),

  removeDocument: (id: string, docId: string) =>
    request<OperatorView>('DELETE', at(id, `/documents/${encodeURIComponent(docId)}`)),

  /** Sends a rejected application back for review. */
  resubmit: (id: string) => request<OperatorView>('POST', at(id, '/resubmit')),

  listStaff: (id: string, signal?: AbortSignal) =>
    request<(PublicUser & { isOwner: boolean })[]>('GET', at(id, '/staff'), { signal }),

  addStaff: (id: string, input: StaffInput) =>
    request<PublicUser>('POST', at(id, '/staff'), { body: input }),

  removeStaff: (id: string, userId: string) =>
    request<PublicUser>('DELETE', at(id, `/staff/${encodeURIComponent(userId)}`)),

  approve: (id: string) => request<OperatorView>('PATCH', at(id, '/approve')),

  reject: (id: string, reason: string) =>
    request<OperatorView>('PATCH', at(id, '/reject'), { body: { reason } }),

  suspend: (id: string, reason: string) =>
    request<OperatorView>('PATCH', at(id, '/suspend'), { body: { reason } }),

  reactivate: (id: string) => request<OperatorView>('PATCH', at(id, '/reactivate')),
};
