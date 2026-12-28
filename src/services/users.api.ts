// /users: the signed-in user's profile, and user management for administrators.
import type {
  AccountStatus, AssignableRole, CreateUserInput, CurrentUser, PublicUser, UpdateProfileInput,
  UserQuery,
} from '../types/api.ts';
import { request, requestPage, upload } from './api.ts';

export const usersApi = {
  /** Includes the permissions of the user's role. */
  getMe: (signal?: AbortSignal) => request<CurrentUser>('GET', '/users/me', { signal }),

  updateMe: (input: UpdateProfileInput) => request<PublicUser>('PATCH', '/users/me', { body: input }),

  /** For passengers. The server ends every session. */
  deleteMe: (currentPassword: string) =>
    request<null>('DELETE', '/users/me', { body: { currentPassword } }),

  uploadAvatar: (file: Blob) => upload<PublicUser>('PUT', '/users/me/avatar', 'avatar', file),

  deleteAvatar: () => request<PublicUser>('DELETE', '/users/me/avatar'),

  list: (query: UserQuery = {}, signal?: AbortSignal) =>
    requestPage<PublicUser>('/users', { query, signal }),

  /** The new user gets an email to set a password. */
  create: (input: CreateUserInput) => request<PublicUser>('POST', '/users', { body: input }),

  get: (id: string, signal?: AbortSignal) =>
    request<PublicUser>('GET', `/users/${encodeURIComponent(id)}`, { signal }),

  setStatus: (id: string, status: AccountStatus, reason?: string) =>
    request<PublicUser>('PATCH', `/users/${encodeURIComponent(id)}/status`, { body: { status, reason } }),

  setRole: (id: string, role: AssignableRole) =>
    request<PublicUser>('PATCH', `/users/${encodeURIComponent(id)}/role`, { body: { role } }),
};
