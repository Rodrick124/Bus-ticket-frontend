// /auth: sign-in, sessions, email and phone verification, passwords.
import type {
  LoginInput, PublicUser, RegisterInput, SessionPayload,
} from '../types/api.ts';
import {
  getAccessToken, refreshSession, request, setAccessToken,
} from './api.ts';

function started(session: SessionPayload) {
  setAccessToken(session.accessToken);
  return session.user;
}

export const authApi = {
  /** The new account is signed in at once, but must verify its email before booking. */
  async register(input: RegisterInput) {
    return started(await request<SessionPayload>('POST', '/auth/register', { body: input }));
  },

  async login(input: LoginInput) {
    return started(await request<SessionPayload>('POST', '/auth/login', { body: input }));
  },

  async logout() {
    try {
      await request<null>('POST', '/auth/logout', { body: {} });
    } finally {
      setAccessToken(null);
    }
  },

  /** Signs out on every device. */
  async logoutAll() {
    try {
      await request<null>('POST', '/auth/logout-all');
    } finally {
      setAccessToken(null);
    }
  },

  me: (signal?: AbortSignal) => request<PublicUser>('GET', '/auth/me', { signal }),

  /** The signed-in user, or null. On a fresh page load this uses the refresh cookie. */
  async currentSession(signal?: AbortSignal): Promise<PublicUser | null> {
    if (!getAccessToken()) {
      const session = await refreshSession();
      return session?.user ?? null;
    }
    return authApi.me(signal);
  },

  forgotPassword: (email: string) =>
    request<null>('POST', '/auth/forgot-password', { body: { email } }),

  /** Also how staff accounts created by an administrator set their first password. */
  resetPassword: (token: string, password: string) =>
    request<null>('POST', '/auth/reset-password', { body: { token, password } }),

  /** Marks the email verified. It does not sign anyone in. */
  verifyEmail: (token: string) =>
    request<PublicUser>('POST', '/auth/verify-email', { body: { token } }),

  /** Sends a new link to the signed-in user's email. */
  resendVerification: () => request<null>('POST', '/auth/resend-verification'),

  /** Other devices are signed out; this one gets a new session. */
  async changePassword(currentPassword: string, newPassword: string) {
    return started(await request<SessionPayload>('PATCH', '/auth/change-password', {
      body: { currentPassword, newPassword },
    }));
  },

  sendPhoneCode: () => request<unknown>('POST', '/auth/phone/send-code'),

  verifyPhone: (code: string) =>
    request<PublicUser>('POST', '/auth/phone/verify', { body: { code } }),
};
