// @vitest-environment jsdom
// The profile functions that use the backend, against a stand-in for its answers.
import {
  AxiosError, type AxiosResponse, type InternalAxiosRequestConfig,
} from 'axios';
import { afterEach, beforeEach, expect, test } from 'vitest';
import * as live from '../src/api/live.ts';
import { http, setAccessToken } from '../src/services/api.ts';

const DB_KEY = 'transpohub.preview.v2';
const user = {
  id: 'u1',
  fullName: 'Ada',
  email: 'ada@example.com',
  phone: '+237677123456',
  role: 'passenger',
  emailVerified: true,
  phoneVerified: true,
  profileImage: null as string | null,
};

let calls: { method?: string; url?: string; body: unknown }[];
let answer: (config: InternalAxiosRequestConfig) => { status?: number; data?: unknown; errors?: unknown };
const originalAdapter = http.defaults.adapter;

beforeEach(() => {
  localStorage.clear();
  calls = [];
  setAccessToken('token');
  http.defaults.adapter = async (config) => {
    const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    calls.push({ method: config.method, url: config.url, body });
    const { status = 200, data = null, errors } = answer(config);
    const response = {
      data: status < 400
        ? { success: true, message: 'OK', data, meta: null }
        : { success: false, message: 'No', errors },
      status,
      statusText: '',
      headers: {},
      config,
    } as AxiosResponse;
    if (status >= 400) throw new AxiosError('No', 'ERR_BAD_REQUEST', config, null, response);
    return response;
  };
});
afterEach(() => { http.defaults.adapter = originalAdapter; });

test('deleting the account sends the password, and says what is still open', async () => {
  answer = () => ({ status: 409, errors: [{ message: 'Refund', code: 'ACCOUNT_HAS_REFUND' }] });
  await expect(live.deleteAccount('secret 123')).rejects.toMatchObject({ code: 'ACCOUNT_HAS_REFUND' });
  answer = () => ({ status: 400, errors: [{ field: 'currentPassword', message: 'Incorrect' }] });
  await expect(live.deleteAccount('wrong')).rejects.toMatchObject({ fields: { currentPassword: 'currentPassword' } });
  answer = () => ({ data: null });
  await live.deleteAccount('secret 123');
  expect(calls.at(-1)).toEqual({ method: 'delete', url: '/users/me', body: { currentPassword: 'secret 123' } });
});

test('only what changed is sent, and the password only when it is needed', async () => {
  answer = () => ({ data: user });
  await live.updateMe({
    name: ' Ada L ', email: 'ADA@example.com', phone: '+237 677 123 456', currentPassword: 'x',
  });
  expect(calls.at(-1)).toEqual({ method: 'patch', url: '/users/me', body: { fullName: 'Ada L' } });

  await live.updateMe({
    name: 'Ada', email: 'new@example.com', phone: user.phone, currentPassword: 'secret 123',
  });
  expect(calls.at(-1)?.body).toEqual({
    fullName: 'Ada', email: 'new@example.com', currentPassword: 'secret 123',
  });
});

test('after a new email the account waits for its check, and the demo stays out of it', async () => {
  const admin = { ...user, role: 'admin' };
  answer = ({ method }) => ({
    data: method === 'patch' ? { ...admin, email: 'new@example.com', emailVerified: false } : admin,
  });
  const saved = await live.updateMe({
    name: 'Ada', email: 'new@example.com', phone: user.phone, currentPassword: 'secret 123',
  });
  expect(saved).toMatchObject({ email: 'new@example.com', verified: false });
  expect(localStorage.getItem(DB_KEY)).toBeNull();
});

test('a wrong password or code is shown on its own field', async () => {
  answer = () => ({ status: 400, errors: [{ field: 'currentPassword', message: 'Incorrect' }] });
  await expect(live.changePassword({ currentPassword: 'a', newPassword: 'b' }))
    .rejects.toMatchObject({ code: 'VALIDATION', fields: { currentPassword: 'currentPassword' } });
  answer = () => ({ status: 400, errors: [{ field: 'code', message: 'Invalid code' }] });
  await expect(live.verifyPhone('123456'))
    .rejects.toMatchObject({ code: 'VALIDATION', fields: { code: 'code' } });
});

test('the picture goes to the avatar address as a file', async () => {
  answer = () => ({ data: { ...user, profileImage: 'http://localhost:5000/uploads/a.jpg' } });
  const saved = await live.uploadAvatar(new Blob(['x'], { type: 'image/jpeg' }));
  expect(saved.avatar).toBe('http://localhost:5000/uploads/a.jpg');
  expect(calls[0]).toMatchObject({ method: 'put', url: '/users/me/avatar' });
  expect((calls[0]!.body as FormData).get('avatar')).toBeInstanceOf(Blob);
});
