// /schedules: weekly departures, from which the backend makes trips.
import type { GeneratedTrips, ScheduleInput, ScheduleView } from '../types/api.ts';
import { request, requestPage } from './api.ts';

const at = (id: string, rest = '') => `/schedules/${encodeURIComponent(id)}${rest}`;

export const schedulesApi = {
  list: (query: { operator?: string; page?: number; limit?: number } = {}) =>
    requestPage<ScheduleView>('/schedules', { query }),
  create: (input: ScheduleInput & { routeId: string }) =>
    request<ScheduleView>('POST', '/schedules', { body: input }),
  /** Trips already made stay as they are. */
  update: (id: string, input: Partial<ScheduleInput>) =>
    request<ScheduleView>('PATCH', at(id), { body: input }),
  setStatus: (id: string, status: 'active' | 'inactive') =>
    request<ScheduleView>('PATCH', at(id, '/status'), { body: { status } }),
  archive: (id: string) => request<unknown>('DELETE', at(id)),
  /** Makes the trips up to and including a day, at most 92 days ahead. */
  generateTrips: (id: string, to: string) =>
    request<GeneratedTrips>('POST', at(id, '/generate-trips'), { body: { to } }),
};
