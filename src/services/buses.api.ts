// /buses: the fleet, for operator staff and administrators.
import type {
  BusInput, BusQuery, BusStatus, BusView, SeatGrid, SeatLayoutOptions,
} from '../types/api.ts';
import { request, requestPage, upload } from './api.ts';

const at = (id: string, rest = '') => `/buses/${encodeURIComponent(id)}${rest}`;

export const busesApi = {
  list: (query: BusQuery = {}, signal?: AbortSignal) =>
    requestPage<BusView>('/buses', { query, signal }),
  create: (input: BusInput & SeatGrid & { seatLayout: SeatLayoutOptions }) =>
    request<BusView>('POST', '/buses', { body: input }),
  get: (id: string, signal?: AbortSignal) => request<BusView>('GET', at(id), { signal }),
  update: (id: string, input: Partial<BusInput>) => request<BusView>('PATCH', at(id), { body: input }),
  archive: (id: string) => request<BusView>('DELETE', at(id)),
  setSeatLayout: (id: string, layout: SeatGrid & SeatLayoutOptions) =>
    request<BusView>('PUT', at(id, '/seat-layout'), { body: layout }),
  setStatus: (id: string, status: BusStatus, reason?: string) =>
    request<BusView>('PATCH', at(id, '/status'), { body: { status, reason } }),
  addImage: (id: string, file: Blob) => upload<BusView>('POST', at(id, '/images'), 'image', file),
  removeImage: (id: string, imageId: string) =>
    request<BusView>('DELETE', at(id, `/images/${encodeURIComponent(imageId)}`)),
};
