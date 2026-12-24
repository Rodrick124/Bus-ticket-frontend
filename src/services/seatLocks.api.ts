// /seat-locks: seats kept for one passenger while they check out. Locking is in trips.api.ts.
import type { SeatLockView } from '../types/api.ts';
import { request } from './api.ts';

const at = (id: string, rest = '') => `/seat-locks/${encodeURIComponent(id)}${rest}`;

/** Proves that this browser made the lock. */
export const lockHeader = (token: string) => ({ 'X-Seat-Lock-Token': token });

export const seatLocksApi = {
  get: (id: string) => request<SeatLockView>('GET', at(id)),
  extend: (id: string, token: string) =>
    request<SeatLockView>('POST', at(id, '/extend'), { headers: lockHeader(token) }),
  release: (id: string, token: string) =>
    request<SeatLockView>('DELETE', at(id), { headers: lockHeader(token) }),
};
