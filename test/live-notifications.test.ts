// The notification functions that use the backend, against a stand-in for its answers.
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, expect, test } from 'vitest';
import * as live from '../src/api/live.ts';
import { notificationPath, toNotification } from '../src/domain/notifications.ts';
import { http, setAccessToken } from '../src/services/api.ts';

let calls: { method?: string; url?: string; body: any }[];
let answer: (config: InternalAxiosRequestConfig) => unknown;
const originalAdapter = http.defaults.adapter;

beforeEach(() => {
  calls = [];
  setAccessToken('token');
  http.defaults.adapter = async (config) => {
    calls.push({
      method: config.method, url: config.url, body: config.data && JSON.parse(config.data),
    });
    return {
      data: { success: true, message: 'OK', data: answer(config), meta: {} },
      status: 200, statusText: '', headers: {}, config,
    } as AxiosResponse;
  };
});
afterEach(() => { http.defaults.adapter = originalAdapter; });

const item = {
  id: 'n1', type: 'ticket_issued', title: 'Ticket ready', body: 'Your ticket is ready.',
  data: { bookingId: 'b1' }, read: false, createdAt: '2026-12-22T10:00:00.000Z',
};
const names = [
  'welcome', 'booking_confirmed', 'payment_successful', 'payment_failed', 'ticket_issued',
  'trip_reminder', 'trip_changed', 'trip_cancelled', 'refund_completed',
];
const preferences = (on: string[] = []) => names.map((type) => ({
  type, label: type, channels: { in_app: true, email: on.includes(type), sms: false },
}));

test('lists notifications in the shape the page uses', async () => {
  answer = ({ url }) => (url?.endsWith('unread-count') ? { unread: 3 } : [item]);
  const page = await live.listNotifications({ page: 2, onlyUnread: true });
  expect(page.unread).toBe(3);
  expect(page.items).toEqual([{
    id: 'n1', type: 'ticketReady', at: item.createdAt, read: false, reference: null,
    bookingId: 'b1', refundId: null, operatorId: null, body: item.body,
  }]);
});

test('marks some or all as read, then loads the list again', async () => {
  answer = (config) => (config.method === 'get' ? [{ ...item, read: true }] : {});
  const { items: [read] } = await live.markNotificationsRead(['n1']);
  expect(read!.read).toBe(true);
  await live.markNotificationsRead();
  expect(calls.map(({ method, url }) => `${method} ${url}`)).toEqual([
    'patch /notifications/n1/read', 'get /notifications', 'get /notifications/unread-count',
    'patch /notifications/read-all', 'get /notifications', 'get /notifications/unread-count',
  ]);
});

test('a topic is on when any of its types is on', async () => {
  answer = () => preferences(['payment_failed', 'trip_cancelled']);
  expect(await live.getNotificationPreferences()).toEqual({
    bookings: { email: true, sms: false },
    reminders: { email: false, sms: false },
    changes: { email: true, sms: false },
  });
});

test('saves only the choices that changed', async () => {
  answer = () => preferences(['trip_changed', 'trip_cancelled']);
  const before = await live.getNotificationPreferences();
  await live.saveNotificationPreferences({ ...before, changes: { email: true, sms: true } });
  expect(calls.at(-1)).toEqual({
    method: 'patch',
    url: '/notifications/preferences',
    body: { preferences: { trip_changed: { sms: true }, trip_cancelled: { sms: true } } },
  });
  // The backend refuses an empty change.
  calls = [];
  expect(await live.saveNotificationPreferences(before)).toEqual(before);
  expect(calls.map(({ method }) => method)).toEqual(['get']);
});

test('staff news opens the page it is about', () => {
  const pathOf = (type: string, data: object, role: 'operator' | 'admin' | 'passenger') =>
    notificationPath(toNotification({ ...item, type, data } as Parameters<typeof toNotification>[0]), role);
  expect(pathOf('operator_new_booking', { bookingId: 'b1' }, 'operator')).toBe('/operator/reservations/b1');
  expect(pathOf('operator_booking_cancelled', { bookingId: 'b1' }, 'operator')).toBe('/operator/reservations/b1');
  expect(pathOf('operator_refund_due', { refundId: 'r1' }, 'operator')).toBe('/operator/refunds/r1');
  expect(pathOf('operator_status_changed', { operatorId: 'o1' }, 'operator')).toBe('/operator/company');
  // A refused applicant is still a passenger.
  expect(pathOf('operator_status_changed', { operatorId: 'o1' }, 'passenger')).toBe('/apply-operator');
  expect(pathOf('admin_application', { operatorId: 'o1' }, 'admin')).toBe('/admin/operators/o1');
  expect(pathOf('admin_payment_account', {}, 'admin')).toBe('/admin/payment-accounts?state=checking');
  expect(pathOf('admin_settlement', {}, 'admin')).toBe('/admin/fees');
  expect(pathOf('welcome', {}, 'passenger')).toBeNull();
});
