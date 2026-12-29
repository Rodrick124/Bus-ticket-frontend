// /trips: public search, one trip and its seats, and the operator's own trips.
import type {
  Fares, ManagedTripView, NewSeatLock, SeatMapView, SegmentFareView, SegmentQuery, TripInput, TripSearchQuery, TripStatusInput,
  TripView,
} from '../types/api.ts';
import { request, requestPage } from './api.ts';

const at = (id: string, rest = '') => `/trips/${encodeURIComponent(id)}${rest}`;

export const tripsApi = {
  /** Trips on sale with enough free seats. Cities are names in any spelling, such as "yaounde". */
  search: (query: TripSearchQuery, signal?: AbortSignal) =>
    requestPage<TripView>('/trips/search', { query, signal }),
  /** The operator's own trips, or every company's for administrators. Agents may not ask for them. */
  listManaged: (query: { date?: string; dateFrom?: string; dateTo?: string; operator?: string; page?: number; limit?: number } = {}) =>
    requestPage<ManagedTripView>('/trips/managed', { query }),
  create: (input: TripInput) => request<{ id: string }>('POST', '/trips', { body: input }),
  /** Prices apply to new bookings only. */
  update: (id: string, input: { fares?: Fares; segmentFares?: SegmentFareView[]; bookingEnabled?: boolean }) =>
    request<unknown>('PATCH', at(id), { body: input }),
  setStatus: (id: string, input: TripStatusInput) =>
    request<unknown>('PATCH', at(id, '/status'), { body: input }),
  changeBus: (id: string, busId: string) =>
    request<unknown>('PATCH', at(id, '/bus'), { body: { busId } }),
  get: (id: string, query: SegmentQuery = {}) => request<TripView>('GET', at(id), { query }),
  seats: (id: string, query: SegmentQuery = {}) =>
    request<SeatMapView>('GET', at(id, '/seats'), { query }),
  /** Replaces the user's earlier lock on this trip. */
  lockSeats: (id: string, input: SegmentQuery & { seats: string[] }) =>
    request<NewSeatLock>('POST', at(id, '/seat-locks'), { body: input }),
};
