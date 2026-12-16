// /routes: routes with their stops. The pages still use demo routes until workstreams 4 and 7
// connect them; the request bodies get exact types then.
import type { RouteQuery, RouteView } from '../types/api.ts';
import { request, requestPage } from './api.ts';

const at = (id: string, rest = '') => `/routes/${encodeURIComponent(id)}${rest}`;
type Body = Record<string, unknown>;

export const routesApi = {
  /** Active routes of approved operators. */
  listPublic: (query: RouteQuery = {}, signal?: AbortSignal) =>
    requestPage<RouteView>('/routes', { query, signal }),
  listManaged: (query: RouteQuery = {}, signal?: AbortSignal) =>
    requestPage<RouteView>('/routes/managed', { query, signal }),
  get: (id: string, signal?: AbortSignal) => request<RouteView>('GET', at(id), { signal }),
  create: (input: Body) => request<RouteView>('POST', '/routes', { body: input }),
  update: (id: string, input: Body) => request<RouteView>('PATCH', at(id), { body: input }),
  archive: (id: string) => request<RouteView>('DELETE', at(id)),
  setStatus: (id: string, status: 'active' | 'inactive') =>
    request<RouteView>('PATCH', at(id, '/status'), { body: { status } }),
  replaceStops: (id: string, stops: Body[]) =>
    request<RouteView>('PUT', at(id, '/stops'), { body: { stops } }),
  addStop: (id: string, stop: Body) => request<RouteView>('POST', at(id, '/stops'), { body: stop }),
  removeStop: (id: string, stopId: string) =>
    request<RouteView>('DELETE', at(id, `/stops/${encodeURIComponent(stopId)}`)),
};
