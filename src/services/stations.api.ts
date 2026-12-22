// /stations: bus stations, agencies and stops.
import type { StationInput, StationQuery, StationView } from '../types/api.ts';
import { request, requestPage } from './api.ts';

const at = (id: string) => `/stations/${encodeURIComponent(id)}`;

export const stationsApi = {
  /** Active stations, for search and booking. */
  listPublic: (query: StationQuery = {}, signal?: AbortSignal) =>
    requestPage<StationView>('/stations', { query, signal }),

  /** Operator staff see their own; administrators see all, in any status. */
  listManaged: (query: StationQuery = {}, signal?: AbortSignal) =>
    requestPage<StationView>('/stations/managed', { query, signal }),

  get: (id: string, signal?: AbortSignal) => request<StationView>('GET', at(id), { signal }),

  create: (input: StationInput) => request<StationView>('POST', '/stations', { body: input }),

  /** null clears an optional field. */
  update: (
    id: string,
    input: { [Key in keyof StationInput]?: StationInput[Key] | null }
      & { status?: 'active' | 'inactive' },
  ) =>
    request<StationView>('PATCH', at(id), { body: input }),

  archive: (id: string) => request<StationView>('DELETE', at(id)),
};
