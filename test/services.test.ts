import {
  AxiosError, type AxiosResponse, type InternalAxiosRequestConfig,
} from 'axios';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { ApiError } from '../src/api/error.ts';
import {
  getAccessToken, http, request, requestPage, setAccessToken,
} from '../src/services/api.ts';
import { authApi } from '../src/services/auth.api.ts';
import { toApiError } from '../src/services/errors.ts';

type Reply = { status: number; body?: unknown } | 'network';
type Handler = (config: InternalAxiosRequestConfig) => Reply | Promise<Reply>;

let handler: Handler;
let calls: InternalAxiosRequestConfig[];
const originalAdapter = http.defaults.adapter;

const ok = (data: unknown, meta: unknown = null) => ({
  status: 200, body: { success: true, message: 'OK', data, meta },
});
const failure = (status: number, message: string, errors: unknown[] = []) => ({
  status, body: { success: false, message, errors, requestId: 'req-1' },
});
const session = (token: string) => ok({
  user: { id: 'u1', fullName: 'Ada', email: 'ada@example.com' },
  accessToken: token,
  accessTokenExpiresIn: 900,
});
const bearer = (config: InternalAxiosRequestConfig) => config.headers.Authorization;

beforeEach(() => {
  calls = [];
  setAccessToken(null);
  http.defaults.adapter = async (config) => {
    calls.push(config);
    const reply = await handler(config);
    if (reply === 'network') throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    const response = {
      data: reply.body, status: reply.status, statusText: '', headers: {}, config,
    } as AxiosResponse;
    if (reply.status >= 400) {
      throw new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, response);
    }
    return response;
  };
});

afterEach(() => {
  http.defaults.adapter = originalAdapter;
});

test('returns the data of the envelope, and the pagination of lists', async () => {
  handler = (config) => (config.url === '/users'
    ? ok([{ id: 'a' }], { page: 2, limit: 1, total: 3 })
    : ok({ hello: 'world' }));
  expect(await request('GET', '/anything')).toEqual({ hello: 'world' });
  const page = await requestPage('/users', { query: { page: 2, search: '' } });
  expect(page).toEqual({ items: [{ id: 'a' }], meta: { page: 2, limit: 1, total: 3 } });
  // Empty filters are left out.
  expect(calls[1]?.params).toEqual({ page: 2 });
});

test('sends the access token from memory', async () => {
  handler = (config) => (config.url === '/auth/login' ? session('first') : ok(null));
  await authApi.login({ email: 'ada@example.com', password: 'secret123' });
  expect(getAccessToken()).toBe('first');
  await request('GET', '/users/me');
  expect(bearer(calls[1]!)).toBe('Bearer first');
});

test('renews an expired token once for requests that fail together, and retries them', async () => {
  setAccessToken('old');
  handler = async (config) => {
    if (config.url === '/auth/refresh-token') {
      await new Promise((resolve) => { setTimeout(resolve, 20); });
      return session('new');
    }
    return bearer(config) === 'Bearer new' ? ok(config.url) : failure(401, 'Token expired');
  };
  const results = await Promise.all([
    request('GET', '/one'), request('GET', '/two'), request('GET', '/three'),
  ]);
  expect(results).toEqual(['/one', '/two', '/three']);
  expect(calls.filter((call) => call.url === '/auth/refresh-token')).toHaveLength(1);
  expect(getAccessToken()).toBe('new');
});

test('reports UNAUTHENTICATED when the session cannot be renewed', async () => {
  setAccessToken('old');
  handler = (config) => (config.url === '/auth/refresh-token'
    ? failure(401, 'Refresh token missing')
    : failure(401, 'Token expired'));
  await expect(request('GET', '/users/me')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  expect(getAccessToken()).toBeNull();
});

test('a wrong password is not an expired session', async () => {
  handler = () => failure(401, 'Invalid email/phone or password');
  await expect(authApi.login({ email: 'ada@example.com', password: 'nope' }))
    .rejects.toMatchObject({ code: 'BAD_CREDENTIALS' });
  expect(calls).toHaveLength(1);
});

test('without a token, the current session comes from the refresh cookie', async () => {
  handler = (config) => (config.url === '/auth/refresh-token' ? session('fresh') : ok(null));
  expect(await authApi.currentSession()).toMatchObject({ email: 'ada@example.com' });
  expect(getAccessToken()).toBe('fresh');

  setAccessToken(null);
  handler = () => failure(401, 'Refresh token missing');
  expect(await authApi.currentSession()).toBeNull();
});

test('connection failures and server errors have no code, so pages offer to try again', async () => {
  handler = () => 'network';
  const offline = await request('GET', '/x').catch((error: Error) => error);
  expect(offline).not.toBeInstanceOf(ApiError);
  expect((offline as { code?: string }).code).toBeUndefined();

  handler = () => failure(500, 'Internal server error');
  const broken = await request('GET', '/x').catch((error: Error) => error);
  expect((broken as { code?: string }).code).toBeUndefined();
  expect(broken).toMatchObject({ status: 500, requestId: 'req-1' });
});

test('field errors become the codes the forms translate', async () => {
  handler = () => failure(422, 'Validation failed', [
    { field: 'fullName', message: 'Full name is too short' },
    { field: 'password', message: 'Password must contain at least one letter and one number' },
    { field: 'address.city', message: 'City is required' },
  ]);
  await expect(request('POST', '/auth/register')).rejects.toMatchObject({
    code: 'VALIDATION',
    fields: { name: 'name', password: 'passwordRules', 'address.city': 'unknown' },
  });

  handler = () => failure(409, 'Account already exists', [
    { field: 'email', message: 'An account with this email already exists' },
    { field: 'phone', message: 'An account with this phone number already exists' },
  ]);
  await expect(request('POST', '/auth/register')).rejects.toMatchObject({
    code: 'VALIDATION', fields: { email: 'emailUsed', phone: 'phoneUsed' },
  });
});

test('statuses and messages map to error codes', () => {
  const from = (status: number, message: string, url = '/x') => toApiError(new AxiosError(
    message, 'ERR_BAD_REQUEST', { url, headers: {} } as InternalAxiosRequestConfig, null,
    {
      data: { success: false, message }, status, statusText: '', headers: {}, config: {},
    } as AxiosResponse,
  ));
  expect(from(403, 'Please verify your email address first')).toMatchObject({ code: 'UNVERIFIED' });
  expect(from(403, 'Your account is suspended. Please contact support.'))
    .toMatchObject({ code: 'ACCOUNT_BLOCKED' });
  expect(from(403, 'Forbidden')).toMatchObject({ code: 'FORBIDDEN' });
  expect(from(400, 'This verification link is invalid or has expired'))
    .toMatchObject({ code: 'INVALID_LINK' });
  expect(from(423, 'Account temporarily locked')).toMatchObject({ code: 'ACCOUNT_LOCKED' });
  expect(from(429, 'Too many requests')).toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  expect(from(413, 'File is too large')).toMatchObject({ code: 'FILE_TOO_LARGE' });
  expect(from(404, 'Not found')).toMatchObject({ code: 'NOT_FOUND' });
});

test('a cancelled request is an AbortError', async () => {
  handler = () => new Promise(() => {});
  const controller = new AbortController();
  http.defaults.adapter = (config) => new Promise((_, reject) => {
    config.signal?.addEventListener?.('abort', () => reject(new AxiosError('canceled', 'ERR_CANCELED', config)));
  });
  const pending = request('GET', '/slow', { signal: controller.signal });
  controller.abort();
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
});

test('operators, their routes and stations from the backend become page shapes', async () => {
  const live = await import('../src/api/live.ts');
  const operator = {
    id: 'op1', name: 'Garanti', slug: 'garanti', description: 'Daily coaches', logo: null,
    email: 'x@example.com', phone: '1', address: { city: 'Douala', region: 'Littoral', country: 'CM' },
  };
  const route = {
    id: 'r1', operatorId: 'op1', operator: null, name: 'Douala – Yaoundé',
    origin: { city: 'Douala', station: null }, destination: { city: 'Yaoundé', station: null },
    stops: [], distanceKm: 240, estimatedDurationMinutes: 240, status: 'active',
  };
  handler = (config) => {
    if (config.url === '/operators/op1') return ok(operator);
    if (config.url === '/routes') return ok([route], { page: 1, limit: 100, total: 1 });
    if (config.url === '/stations') {
      return ok([{ id: 's1', name: 'Mvan', city: 'Yaoundé', type: 'terminal' }]);
    }
    return ok([operator], { page: 1, limit: 100, total: 1 });
  };
  expect(await live.listOperators()).toEqual([{
    id: 'op1', name: 'Garanti', description: 'Daily coaches', city: 'Douala', logo: null,
    routeCount: null,
  }]);
  const profile = await live.getOperator('op1');
  expect(profile.routeCount).toBe(1);
  expect(profile.routes).toEqual([{
    from: 'douala', to: 'yaounde', fromName: 'Douala', toName: 'Yaoundé',
    durationMinutes: 240, price: null,
  }]);
  expect(calls.find((call) => call.url === '/routes')?.params).toMatchObject({ operator: 'op1' });
  expect(await live.listStations()).toEqual([
    { id: 's1', name: 'Mvan', city: 'yaounde', type: 'terminal' },
  ]);
});
