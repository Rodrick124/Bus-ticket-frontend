// The one HTTP client for the backend (/api/v1). The access token lives in memory only. The refresh
// token is an httpOnly cookie the browser sends to /auth, so page scripts never see it.
import axios, { type AxiosInstance, type AxiosRequestConfig, type Method } from 'axios';
import { ApiError } from '../api/error.ts';
import { config } from '../config.ts';
import type { Envelope, PaginationMeta, SessionPayload } from '../types/api.ts';
import { toApiError } from './errors.ts';

export const http: AxiosInstance = axios.create({
  baseURL: config.apiUrl,
  withCredentials: true,
  timeout: 20_000,
});

let accessToken: string | null = null;

export const getAccessToken = () => accessToken;
export function setAccessToken(token: string | null) {
  accessToken = token;
}

// The backend revokes every session of a user when a used refresh token comes back, so only one
// refresh may be in flight: within this tab through `refreshing`, across tabs through a lock.
let refreshing: Promise<SessionPayload | null> | null = null;
const LOCK = 'transpohub-auth-refresh';

async function postRefresh(): Promise<SessionPayload | null> {
  try {
    const { data } = await http.post<Envelope<SessionPayload>>('/auth/refresh-token', {});
    setAccessToken(data.data.accessToken);
    return data.data;
  } catch (error) {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    // No cookie, or one that is expired, revoked or reused: the user is signed out.
    if (status === 401 || status === 403) {
      setAccessToken(null);
      return null;
    }
    throw toApiError(error);
  }
}

/** A new access token from the refresh cookie, or null when there is no session. */
export function refreshSession(): Promise<SessionPayload | null> {
  refreshing ??= (async () => {
    try {
      const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
      return locks ? await locks.request(LOCK, postRefresh) : await postRefresh();
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export interface RequestOptions {
  body?: unknown;
  query?: object;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  /** For downloads. */
  responseType?: AxiosRequestConfig['responseType'];
}

// These answer 401 for reasons other than an expired access token.
const NO_RETRY = /^\/auth\/(login|register|refresh-token|logout|forgot-password|reset-password|verify-email)$/;

/** Leaves out empty values, so `{ search: '' }` does not filter by an empty string. */
function cleanQuery(query?: object) {
  if (!query) return undefined;
  return Object.fromEntries(Object.entries(query).filter(([, value]) => value !== undefined && value !== null && value !== ''));
}

async function send<T>(method: Method, path: string, options: RequestOptions, retried = false) {
  try {
    return await http.request<T>({
      method,
      url: path,
      data: options.body,
      params: cleanQuery(options.query),
      signal: options.signal,
      responseType: options.responseType,
      headers: {
        ...options.headers,
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
      },
    });
  } catch (error) {
    const expired = axios.isAxiosError(error) && error.response?.status === 401;
    if (!expired || retried || NO_RETRY.test(path)) throw toApiError(error);
    const session = await refreshSession();
    if (!session) throw new ApiError('UNAUTHENTICATED', 'Sign in to continue.');
    return send<T>(method, path, options, true);
  }
}

/** Sends a request and returns the envelope's `data`. */
export async function request<T>(method: Method, path: string, options: RequestOptions = {}) {
  const { data } = await send<Envelope<T>>(method, path, options);
  return data.data;
}

/** For list endpoints: the items and the pagination. */
export async function requestPage<T>(path: string, options: RequestOptions = {}) {
  const { data } = await send<Envelope<T[]>>('GET', path, options);
  return { items: data.data, meta: data.meta as PaginationMeta };
}

/** For file downloads, which come without an envelope. */
export async function requestBlob(path: string, options: RequestOptions = {}) {
  const { data } = await send<Blob>('GET', path, { ...options, responseType: 'blob' });
  return data;
}

/** Sends one file as multipart form data, with any other fields. */
export function upload<T>(
  method: Method,
  path: string,
  field: string,
  file: Blob,
  extra: Record<string, string> = {},
  signal?: AbortSignal,
) {
  const body = new FormData();
  for (const [name, value] of Object.entries(extra)) body.append(name, value);
  body.append(field, file);
  return request<T>(method, path, { body, signal });
}
