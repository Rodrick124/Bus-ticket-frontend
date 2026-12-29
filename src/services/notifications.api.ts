// /notifications: the signed-in user's messages, and how they want to be told.
import type {
  NotificationChanges, NotificationPreference, ServerNotification,
} from '../types/api.ts';
import { request, requestPage } from './api.ts';

export const notificationsApi = {
  /** Newest first. */
  list: (query: { page?: number; limit?: number; unread?: boolean } = {}, signal?: AbortSignal) =>
    requestPage<ServerNotification>('/notifications', { query, signal }),

  countUnread: (signal?: AbortSignal) =>
    request<{ unread: number }>('GET', '/notifications/unread-count', { signal }),

  markRead: (id: string) =>
    request<ServerNotification>('PATCH', `/notifications/${encodeURIComponent(id)}/read`),

  markAllRead: () => request<{ updated: number }>('PATCH', '/notifications/read-all'),

  getPreferences: (signal?: AbortSignal) =>
    request<NotificationPreference[]>('GET', '/notifications/preferences', { signal }),

  /** Send only what changes. An empty change is refused. */
  updatePreferences: (preferences: NotificationChanges) =>
    request<NotificationPreference[]>('PATCH', '/notifications/preferences', {
      body: { preferences },
    }),
};
