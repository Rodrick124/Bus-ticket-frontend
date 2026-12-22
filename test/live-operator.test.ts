// @vitest-environment jsdom
// The operator functions that use the backend, against a stand-in for its answers.
import {
  AxiosError, type AxiosResponse, type InternalAxiosRequestConfig,
} from 'axios';
import { afterEach, beforeEach, expect, test } from 'vitest';
import * as live from '../src/api/live.ts';
import { http, setAccessToken } from '../src/services/api.ts';

const me = {
  id: 'u1', fullName: 'Owner', email: 'owner@example.com', phone: '+237677000001', role: 'operator',
  operatorId: 'op1', emailVerified: true, phoneVerified: false, profileImage: null, status: 'active',
};
const operator = {
  id: 'op1',
  name: 'Fresh Lines',
  slug: 'fresh-lines',
  description: null,
  logo: null,
  email: 'fresh@example.com',
  phone: '+237677000002',
  address: { street: null, city: 'Douala', region: null, country: 'CM' },
  registrationNumber: null,
  taxId: null,
  status: 'approved',
  owner: 'u1',
  documents: [{
    id: 'd1', type: 'insurance', originalName: 'cover.pdf', mimeType: 'application/pdf', size: 2048,
    uploadedAt: '2026-12-01T10:00:00.000Z',
  }],
  submittedAt: '2026-11-30T10:00:00.000Z',
  rejectionReason: null,
  suspensionReason: null,
};

let calls: { method?: string; url?: string; body: unknown }[];
let answer: (config: InternalAxiosRequestConfig) => {
  status?: number; data?: unknown; errors?: unknown; message?: string;
};
const originalAdapter = http.defaults.adapter;

/** Answers `/auth/me` and `/operators/me`, and passes anything else to `rest`. */
const withCompany = (rest: typeof answer): typeof answer => (config) => {
  if (config.url === '/auth/me') return { data: me };
  if (config.url === '/operators/me') return { data: operator };
  return rest(config);
};

beforeEach(() => {
  calls = [];
  setAccessToken('token');
  http.defaults.adapter = async (config) => {
    const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    calls.push({ method: config.method, url: config.url, body });
    const {
      status = 200, data = null, errors, message = 'No',
    } = answer(config);
    const response = {
      data: status < 400
        ? { success: true, message: 'OK', data, meta: { page: 1, limit: 100, total: 1 } }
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

test('the company comes with its documents, and who owns it', async () => {
  answer = withCompany(() => ({}));
  const company = await live.getCompany();
  expect(company).toMatchObject({
    name: 'Fresh Lines', street: '', city: 'Douala', status: 'approved', isOwner: true,
    documents: [{ id: 'd1', type: 'insurance', name: 'cover.pdf', size: 2048 }],
  });
});

test('an approved company is saved without its name, and errors reach the right fields', async () => {
  answer = withCompany(() => ({ data: operator }));
  await live.saveCompany({
    name: 'Fresh Lines', description: ' New ', email: 'fresh@example.com', phone: '677000002',
    street: '', city: 'Douala', region: 'Littoral', registrationNumber: '', taxId: '',
  });
  const sent = calls.at(-1);
  expect(sent?.url).toBe('/operators/op1');
  expect(sent?.body).not.toHaveProperty('name');
  expect(sent?.body).toMatchObject({ description: 'New', address: { city: 'Douala', region: 'Littoral' } });

  answer = withCompany(() => ({ status: 422, errors: [{ field: 'address.city', message: 'Too short' }] }));
  await expect(live.saveCompany({
    name: 'Fresh Lines', description: '', email: 'fresh@example.com', phone: '677000002',
    street: '', city: 'D', region: '', registrationNumber: '', taxId: '',
  })).rejects.toMatchObject({ code: 'VALIDATION', fields: { city: 'city' } });
});

test('stations: codes in capitals, empty fields cleared, and a used code is named', async () => {
  answer = () => ({ data: { id: 's1', name: 'Akwa', code: 'DLA-AKWA', type: 'agency', city: 'Douala' } });
  const form = {
    name: 'Akwa', code: 'dla-akwa', type: 'agency' as const, city: 'Douala', region: '', address: '', phone: '',
  };
  await live.saveStation(form);
  expect(calls.at(-1)).toMatchObject({ method: 'post', url: '/stations' });
  expect(calls.at(-1)?.body).toEqual({ name: 'Akwa', code: 'DLA-AKWA', type: 'agency', city: 'Douala' });

  await live.saveStation(form, 's1');
  expect(calls.at(-1)).toMatchObject({ method: 'patch', url: '/stations/s1' });
  expect(calls.at(-1)?.body).toMatchObject({ region: null, address: null, phone: null });

  answer = () => ({ status: 409, errors: [{ field: 'code', message: 'Code already used' }] });
  await expect(live.saveStation(form)).rejects.toMatchObject({ fields: { code: 'codeUsed' } });

  answer = () => ({ status: 409, message: 'Cannot archive this station: still in use by 2 active agent(s).' });
  await expect(live.archiveStation('s1')).rejects.toMatchObject({ code: 'IN_USE' });
});

test('closed staff accounts are left out, and the owner and current user are marked', async () => {
  answer = withCompany(() => ({
    data: [
      { ...me, isOwner: true },
      { ...me, id: 'u2', fullName: 'Second', isOwner: false },
      { ...me, id: 'u3', fullName: 'Gone', isOwner: false, status: 'deactivated' },
    ],
  }));
  const staff = await live.listStaff();
  expect(staff.map((person) => [person.name, person.isOwner, person.isYou]))
    .toEqual([['Owner', true, true], ['Second', false, false]]);
});

test('agents: a used employee number is named, and no station is sent as null', async () => {
  const agent = {
    id: 'a1', status: 'active', employeeId: null, operator: null, deactivatedAt: null,
    user: {
      id: 'u9', fullName: 'Desk', email: 'desk@example.com', phone: '+237677000009', status: 'active',
      profileImage: null, lastLoginAt: null,
    },
    station: { id: 's1', name: 'Akwa', code: 'DLA-AKWA', city: 'Douala' },
  };
  answer = () => ({ data: agent });
  const created = await live.createAgent({
    name: 'Desk', email: 'desk@example.com', phone: '677000009', employeeId: ' ', stationId: '',
  });
  expect(calls.at(-1)?.body).toEqual({ fullName: 'Desk', email: 'desk@example.com', phone: '677000009' });
  expect(created).toMatchObject({ name: 'Desk', station: { id: 's1', name: 'Akwa' }, employeeId: '' });

  await live.updateAgent('a1', { employeeId: '', stationId: '' });
  expect(calls.at(-1)?.body).toEqual({ employeeId: '', stationId: null });

  answer = () => ({ status: 409, errors: [{ field: 'employeeId', message: 'Already used' }] });
  await expect(live.updateAgent('a1', { employeeId: 'E1', stationId: '' }))
    .rejects.toMatchObject({ fields: { employeeId: 'employeeIdUsed' } });
});
