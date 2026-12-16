// /buses: the fleet, for operator staff and administrators. The pages still use the demo fleet
// (src/api/fleet.js) until workstream 7 connects them; the request bodies get exact types then.
import type { BusQuery, BusStatus, BusView } from '../types/api.ts';
import { request, requestPage, upload } from './api.ts';

const at = (id: string, rest = '') => `/buses/${encodeURIComponent(id)}${rest}`;
type Body = Record<string, unknown>;

export const busesApi = {
  list: (query: BusQuery = {}, signal?: AbortSignal) =>
    requestPage<BusView>('/buses', { query, signal }),
  create: (input: Body) => request<BusView>('POST', '/buses', { body: input }),
  get: (id: string, signal?: AbortSignal) => request<BusView>('GET', at(id), { signal }),
  update: (id: string, input: Body) => request<BusView>('PATCH', at(id), { body: input }),
  archive: (id: string) => request<BusView>('DELETE', at(id)),
  getSeatLayout: (id: string, signal?: AbortSignal) =>
    request<unknown>('GET', at(id, '/seat-layout'), { signal }),
  setSeatLayout: (id: string, layout: Body) =>
    request<BusView>('PUT', at(id, '/seat-layout'), { body: layout }),
  setStatus: (id: string, status: BusStatus, reason?: string) =>
    request<BusView>('PATCH', at(id, '/status'), { body: { status, reason } }),
  addImage: (id: string, file: Blob) => upload<BusView>('POST', at(id, '/images'), 'image', file),
  removeImage: (id: string, imageId: string) =>
    request<BusView>('DELETE', at(id, `/images/${encodeURIComponent(imageId)}`)),
};
