// @vitest-environment jsdom
// The admin functions that use the backend, against a stand-in for its answers.
import {
  AxiosError, type AxiosResponse, type InternalAxiosRequestConfig,
} from 'axios';
import { afterEach, beforeEach, expect, test } from 'vitest';
import * as live from '../src/api/live.ts';
import { http, setAccessToken } from '../src/services/api.ts';

const user = (id: string, role: string, extra = {}) => ({
  id,
  fullName: `Person ${id}`,
  email: `${id}@example.com`,
  phone: '+237677000001',
  role,
  operatorId: null,
  emailVerified: true,
  phoneVerified: false,
  profileImage: null,
  status: 'active',
  lastLoginAt: null,
  createdAt: '2026-12-01T10:00:00.000Z',
  ...extra,
});
const application = {
  id: 'op1',
  name: 'Fresh Lines',
  slug: 'fresh-lines',
  description: 'Douala to Kribi',
  logo: null,
  email: 'fresh@example.com',
  phone: '+237677000002',
  address: { street: null, city: 'Douala', region: null, country: 'CM' },
  registrationNumber: 'RC-1',
  taxId: null,
  status: 'pending',
  owner: 'u1',
  documents: [{
    id: 'd1', type: 'insurance', originalName: 'cover.pdf', mimeType: 'application/pdf', size: 2048,
    uploadedAt: '2026-12-01T10:00:00.000Z',
  }],
  submittedAt: '2026-11-30T10:00:00.000Z',
  rejectionReason: null,
  suspensionReason: null,
};

interface Answer {
  status?: number; data?: unknown; errors?: unknown; message?: string; total?: number;
}
let calls: { method?: string; url?: string; body: unknown; params: Record<string, unknown> }[];
let answer: (config: InternalAxiosRequestConfig) => Answer;
const originalAdapter = http.defaults.adapter;

beforeEach(() => {
  calls = [];
  setAccessToken('token');
  http.defaults.adapter = async (config) => {
    const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    calls.push({
      method: config.method, url: config.url, body, params: config.params ?? {},
    });
    const {
      status = 200, data = null, errors, message = 'No', total = 1,
    } = answer(config);
    const response = {
      data: status < 400
        ? {
          success: true, message: 'OK', data, meta: { page: 1, limit: 20, total, totalPages: Math.ceil(total / 20) },
        }
        : { success: false, message, errors },
      status,
      statusText: '',
      headers: {},
      config,
    } as AxiosResponse;
    if (status >= 400) throw new AxiosError(message, 'ERR_BAD_REQUEST', config, null, response);
    return response;
  };
});
afterEach(() => { http.defaults.adapter = originalAdapter; });

test('an application is reviewed with its owner, and has no staff yet', async () => {
  answer = (config) => {
    if (config.url === '/operators/op1') return { data: application };
    if (config.url === '/users/u1') return { data: user('u1', 'passenger') };
    return { status: 500 };
  };
  const review = await live.getAdminOperator('op1');
  expect(review).toMatchObject({
    name: 'Fresh Lines',
    status: 'pending',
    city: 'Douala',
    registrationNumber: 'RC-1',
    owner: { id: 'u1', name: 'Person u1' },
    documents: [{ id: 'd1', name: 'cover.pdf' }],
    staff: [],
    stations: [],
    agents: [],
    paymentInstructions: null,
  });
  // Staff, stations and agents are asked for only once the company is approved.
  expect(calls.map((call) => call.url)).toEqual(['/operators/op1', '/users/u1']);
});

test('decisions call the backend, and a short reason shows on its field', async () => {
  let current = application;
  answer = (config) => {
    if (config.method === 'patch' && config.url === '/operators/op1/reject') {
      const { reason } = JSON.parse(config.data);
      if (reason.length < 5) {
        return { status: 400, message: 'Validation failed', errors: [{ field: 'reason', message: 'Too short' }] };
      }
      current = { ...application, status: 'rejected', rejectionReason: reason };
      return { data: current };
    }
    if (config.method === 'patch' && config.url === '/operators/op1/approve') {
      return {
        status: 409, message: 'The operator has not uploaded any verification documents yet',
      };
    }
    if (config.url === '/operators/op1') return { data: current };
    if (config.url === '/users/u1') return { data: user('u1', 'passenger') };
    return { status: 500 };
  };
  await expect(live.approveOperator('op1')).rejects.toMatchObject({ code: 'DOCUMENTS_REQUIRED' });
  await expect(live.rejectOperator('op1', 'no')).rejects.toMatchObject({ code: 'VALIDATION', fields: { reason: 'reason' } });
  const refused = await live.rejectOperator('op1', '  No licence  ');
  expect(refused).toMatchObject({ status: 'rejected', rejectionReason: 'No licence' });
  expect(calls.find((call) => call.url === '/operators/op1/reject' && (call.body as { reason: string }).reason === 'No licence')).toBeTruthy();
});

test('accounts come a page at a time, with their company and who is signed in', async () => {
  answer = (config) => {
    if (config.url === '/users') return { data: [user('u2', 'operator', { operatorId: 'op1' })], total: 45 };
    if (config.url === '/auth/me') return { data: user('me', 'admin') };
    if (config.url === '/operators') return { data: [{ ...application, status: 'approved' }] };
    return { status: 500 };
  };
  const page = await live.listAdminUsers({
    page: 2, role: 'operator', status: 'active', search: ' ann ',
  });
  expect(page).toMatchObject({
    total: 45, pageCount: 3, you: 'me', items: [{ id: 'u2', operatorName: 'Fresh Lines', role: 'operator' }],
  });
  expect(calls.find((call) => call.url === '/users')?.params).toMatchObject({
    page: 2, limit: 20, role: 'operator', status: 'active', search: 'ann',
  });
});

test('own-account and staff-role refusals have their own messages', async () => {
  answer = (config) => (config.url === '/users/me/status' || config.url?.endsWith('/status')
    ? { status: 403, message: 'You cannot change your own account through this endpoint' }
    : { status: 409, message: 'This account is linked to an operator' });
  await expect(live.setUserStatus('me', 'suspended')).rejects.toMatchObject({ code: 'OWN_ACCOUNT' });
  await expect(live.setUserRole('u2', 'passenger')).rejects.toMatchObject({ code: 'STAFF_ROLE' });
});

test('new logins go to the right place for each role', async () => {
  answer = (config) => ({ data: config.url === '/agents' ? { id: 'a1' } : user('n1', 'admin') });
  const person = { name: ' New Person ', email: 'new@example.com', phone: '677000333' };
  await expect(live.addLogin({ ...person, role: 'agent', operatorId: '' }))
    .rejects.toMatchObject({ fields: { operatorId: 'required' } });
  await live.addLogin({ ...person, role: 'agent', operatorId: 'op1' });
  await live.addLogin({ ...person, role: 'operator', operatorId: 'op1' });
  const made = await live.addLogin({ ...person, role: 'admin', operatorId: '' });
  expect(made.user?.role).toBe('admin');
  expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
    'post /agents', 'post /operators/op1/staff', 'post /users',
  ]);
  expect(calls[0]!.body).toMatchObject({ fullName: 'New Person', operatorId: 'op1' });
  expect(calls[2]!.body).toMatchObject({ role: 'admin' });
});

test('the audit log shows who did what, and filters by Cameroon days', async () => {
  answer = () => ({
    data: [{
      id: 'l1',
      actor: { fullName: 'Ada Admin', email: 'ada@example.com', role: 'admin' },
      action: 'operator.approved',
      targetType: 'Operator',
      targetId: 'op1',
      details: { reason: null, name: 'Fresh Lines' },
      createdAt: '2026-12-02T09:00:00.000Z',
    }],
  });
  const page = await live.listAuditLog({
    page: 1, action: 'operator.approved', from: '2026-12-02', to: '2026-12-02',
  });
  expect(page.items[0]).toMatchObject({
    actorName: 'Ada Admin', actorRole: 'admin', target: 'Operator op1', details: 'name: Fresh Lines',
  });
  // Cameroon is one hour ahead of UTC.
  expect(calls[0]!.params).toMatchObject({
    action: 'operator.approved', from: '2026-12-01T23:00:00.000Z', to: '2026-12-02T23:00:00.000Z',
  });
});
