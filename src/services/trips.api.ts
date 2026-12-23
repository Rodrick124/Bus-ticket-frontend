// /trips: public search, one trip and its seats. INTEGRATION PLACEHOLDER: the operator dashboard
// does not create or change trips here yet.
import type {
  NewSeatLock, SeatMapView, SegmentQuery, TripSearchQuery, TripView,
} from '../types/api.ts';
import { request, requestPage } from './api.ts';

const at = (id: string, rest = '') => `/trips/${encodeURIComponent(id)}${rest}`;

export const tripsApi = {
  /** Trips on sale with enough free seats. Cities are names in any spelling, such as "yaounde". */
  search: (query: TripSearchQuery, signal?: AbortSignal) =>
    requestPage<TripView>('/trips/search', { query, signal }),
  /** The operator's own trips on one day, for its staff. */
  listManaged: (query: { date?: string; page?: number; limit?: number } = {}) =>
    requestPage<TripView>('/trips/managed', { query }),
  get: (id: string, query: SegmentQuery = {}) => request<TripView>('GET', at(id), { query }),
  seats: (id: string, query: SegmentQuery = {}) =>
    request<SeatMapView>('GET', at(id, '/seats'), { query }),
  /** Replaces the user's earlier lock on this trip. */
  lockSeats: (id: string, input: SegmentQuery & { seats: string[] }) =>
    request<NewSeatLock>('POST', at(id, '/seat-locks'), { body: input }),
};
