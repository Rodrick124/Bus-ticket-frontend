// The parts of the page API that the backend already serves: accounts and sessions. They return
// the same shapes as the demo (src/api/mock.js), so pages work with either. Everything else still
// comes from the demo; see src/api/index.js and API_DOCS.md.
import { ApiError, type RequestError } from './error.ts';
import { previewAdoptUser } from './mock.js';
import { authApi } from '../services/auth.api.ts';
import { usersApi } from '../services/users.api.ts';
import type { PublicUser } from '../types/api.ts';
import type { LegacyRole, User } from '../types/domain.ts';

/**
 * INTEGRATION PLACEHOLDER: the dashboards still use the demo's role names and its sample agency.
 * Workstreams 3 and 7 switch them to the backend's roles and the operator's real id.
 */
const legacyRole: Record<PublicUser['role'], LegacyRole | 'admin'> = {
  passenger: 'traveler',
  operator: 'agency',
  agent: 'agency',
  admin: 'admin',
  super_admin: 'admin',
};
const DEMO_AGENCY = 'demo-1';

function toUser(user: PublicUser): User {
  const role = legacyRole[user.role] ?? 'traveler';
  const result: User = {
    name: user.fullName,
    email: user.email,
    phone: user.phone,
    verified: user.emailVerified,
    role,
    agencyId: role === 'agency' ? DEMO_AGENCY : null,
  };
  previewAdoptUser(result);
  return result;
}

/** The forms call the new password `newPassword`. */
async function renamingPassword<T>(work: Promise<T>) {
  try {
    return await work;
  } catch (error) {
    if (error instanceof ApiError && error.fields.password) {
      const { password, ...fields } = error.fields;
      error.fields = { ...fields, newPassword: password };
    }
    throw error;
  }
}

export async function me() {
  try {
    const user = await authApi.currentSession();
    return user && toUser(user);
  } catch (error) {
    if ((error as RequestError).code === 'UNAUTHENTICATED') return null;
    throw error;
  }
}

export async function login({ email, password }: { email: string; password: string }) {
  return toUser(await authApi.login({ email: email.trim(), password }));
}

export async function register({
  name, email, phone, password,
}: { name: string; email: string; phone: string; password: string }) {
  const user = await renamingPassword(authApi.register({
    fullName: name.trim(), email: email.trim(), phone: phone.trim(), password,
  }));
  return toUser(user);
}

export async function logout() {
  await authApi.logout();
}

/** Verifying does not sign anyone in: this returns the user only if they already were. */
export async function verifyEmail({ token }: { token: string }) {
  await authApi.verifyEmail(token);
  return me();
}

/** The backend sends the link to the signed-in user's own email. */
export async function resendVerification() {
  await authApi.resendVerification();
  return { previewToken: null };
}

export async function forgotPassword({ email }: { email: string }) {
  await authApi.forgotPassword(email.trim());
  return { previewToken: null };
}

export async function resetPassword({ token, password }: { token: string; password: string }) {
  await renamingPassword(authApi.resetPassword(token, password));
  return null;
}

/** Changing the phone needs the current password, which the profile form asks for from workstream 6. */
export async function updateMe({ name, phone }: { name: string; phone: string }) {
  const current = await authApi.me();
  const changed = phone.trim() !== current.phone;
  return toUser(await usersApi.updateMe({
    fullName: name.trim(),
    ...(changed && { phone: phone.trim() }),
  }));
}
