// /routes: routes with their stops.
import type {
  PopularRouteView, RouteInput, RouteQuery, RouteView, StopInput,
} from '../types/api.ts';
import { request, requestPage } from './api.ts';

const at = (id: string, rest = '') => `/routes/${encodeURIComponent(id)}${rest}`;

export const routesApi = {
  /** Active routes of approved operators. */
  listPublic: (query: RouteQuery = {}, signal?: AbortSignal) =>
    requestPage<RouteView>('/routes', { query, signal }),
  /** City pairs on sale in the next 7 days, the most booked first. */
  popular: (limit: number) =>
    request<PopularRouteView[]>('GET', '/routes/popular', { query: { limit } }),
  listManaged: (query: RouteQuery = {}, signal?: AbortSignal) =>
    requestPage<RouteView>('/routes/managed', { query, signal }),
  get: (id: string, signal?: AbortSignal) => request<RouteView>('GET', at(id), { signal }),
  create: (input: RouteInput & { stops: StopInput[] }) =>
    request<RouteView>('POST', '/routes', { body: input }),
  update: (id: string, input: Partial<RouteInput>) =>
    request<RouteView>('PATCH', at(id), { body: input }),
  archive: (id: string) => request<RouteView>('DELETE', at(id)),
  setStatus: (id: string, status: 'active' | 'inactive') =>
    request<RouteView>('PATCH', at(id, '/status'), { body: { status } }),
  replaceStops: (id: string, stops: StopInput[]) =>
    request<RouteView>('PUT', at(id, '/stops'), { body: { stops } }),
};
