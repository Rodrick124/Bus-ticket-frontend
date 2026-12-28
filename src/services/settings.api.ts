// /settings: the platform's rules, for super admins.
import type { BookingRules, PlatformRules, SecurityRules } from '../types/settings.ts';
import { request } from './api.ts';

export const settingsApi = {
  get: () => request<PlatformRules>('GET', '/settings'),
  saveBookings: (settings: BookingRules, version: number) =>
    request<PlatformRules>('PUT', '/settings/bookings', { body: { version, settings } }),
  saveSecurity: (settings: SecurityRules, version: number) =>
    request<PlatformRules>('PUT', '/settings/security', { body: { version, settings } }),
};
