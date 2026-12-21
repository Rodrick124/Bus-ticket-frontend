// The parts of the page API that the backend already serves: accounts and sessions. They return
// the same shapes as the demo (src/api/mock.js), so pages work with either. Everything else still
// comes from the demo; see src/api/index.js and API_DOCS.md.
import { isStaffRole } from '../constants/permissions.ts';
import { authApi } from '../services/auth.api.ts';
import { placeId } from '../domain/search.ts';
import { operatorsApi } from '../services/operators.api.ts';
import { routesApi } from '../services/routes.api.ts';
import { stationsApi } from '../services/stations.api.ts';
import { usersApi } from '../services/users.api.ts';
import type { ApplyOperatorInput, PublicUser } from '../types/api.ts';
import type { User } from '../types/domain.ts';
import { ApiError, type RequestError } from './error.ts';
import { previewAdoptUser } from './mock.js';

/**
 * INTEGRATION PLACEHOLDER: the operator dashboard still shows the demo's sample agency, whatever
 * operator the staff member works for. Workstream 7 uses `operatorId` instead.
 */
const DEMO_AGENCY = 'demo-1';

function toUser(user: PublicUser, previousEmail?: string): User {
  const result: User = {
    name: user.fullName,
    email: user.email,
    phone: user.phone,
    verified: user.emailVerified,
    role: user.role,
    agencyId: isStaffRole(user.role) ? DEMO_AGENCY : null,
    avatar: user.profileImage,
    phoneVerified: user.phoneVerified,
  };
  previewAdoptUser(result, previousEmail);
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

/** Signs out on every device, this one included. */
export async function logoutAll() {
  await authApi.logoutAll();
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

export interface ProfileForm {
  name: string;
  email: string;
  phone: string;
  /** Needed to change the email or the phone. */
  currentPassword?: string;
}

/** A new email or phone starts unverified. The backend emails a link to the new address. */
export async function updateMe({
  name, email, phone, currentPassword,
}: ProfileForm) {
  const current = await authApi.me();
  const newEmail = email.trim().toLowerCase();
  const newPhone = phone.trim();
  const emailChanged = newEmail !== current.email;
  const phoneChanged = newPhone.replace(/[\s().-]/g, '') !== current.phone;
  return toUser(await usersApi.updateMe({
    fullName: name.trim(),
    ...(emailChanged && { email: newEmail }),
    ...(phoneChanged && { phone: newPhone }),
    ...((emailChanged || phoneChanged) && currentPassword && { currentPassword }),
  }), current.email);
}

export async function uploadAvatar(photo: Blob) {
  return toUser(await usersApi.uploadAvatar(photo));
}

export async function deleteAvatar() {
  return toUser(await usersApi.deleteAvatar());
}

/** Other devices are signed out. This one stays signed in. */
export async function changePassword({
  currentPassword, newPassword,
}: { currentPassword: string; newPassword: string }) {
  return toUser(await authApi.changePassword(currentPassword, newPassword));
}

/** Texts a six-digit code to the user's phone. */
export async function sendPhoneCode(): Promise<{ previewCode: string | null }> {
  await authApi.sendPhoneCode();
  return { previewCode: null };
}

export async function verifyPhone(code: string) {
  return toUser(await authApi.verifyPhone(code));
}

export interface ApplicationForm {
  companyName: string;
  email: string;
  phone: string;
  city: string;
  description: string;
  registrationNumber: string;
}

/** What the passenger sees of their own application. */
const toApplication = (operator: Record<string, unknown>) => ({
  name: operator.name as string,
  status: operator.status as string,
  submittedAt: (operator.submittedAt as string | undefined) ?? null,
  rejectionReason: (operator.rejectionReason as string | null | undefined) ?? null,
});

/** The operator the user applied for or works for, or null. */
export async function getMyApplication() {
  try {
    return toApplication(await operatorsApi.getMine());
  } catch (error) {
    if ((error as RequestError).code === 'NOT_FOUND') return null;
    throw error;
  }
}

export async function applyAsOperator(form: ApplicationForm) {
  const input: ApplyOperatorInput = {
    name: form.companyName.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    address: { city: form.city.trim() },
    ...(form.description.trim() && { description: form.description.trim() }),
    ...(form.registrationNumber.trim() && { registrationNumber: form.registrationNumber.trim() }),
  };
  try {
    return toApplication(await operatorsApi.apply(input));
  } catch (error) {
    // The form's names differ from the backend's.
    if (error instanceof ApiError && Object.keys(error.fields).length) {
      const { name, 'address.city': city, ...fields } = error.fields;
      error.fields = {
        ...fields,
        ...(name && { companyName: error.details.status === 409 ? 'agencyName' : 'companyName' }),
        ...(city && { city: 'city' }),
      };
    }
    throw error;
  }
}

// Public information about operators and stations comes from the backend. Trips and fares do not
// yet (backend module 6), so the operator page lists routes without prices.

export async function listOperators() {
  const { items } = await operatorsApi.list({ limit: 100, sort: 'name' });
  return items.map((operator) => ({
    id: operator.id,
    name: operator.name,
    description: operator.description ?? null,
    city: operator.address?.city ?? null,
    logo: operator.logo ?? null,
    routeCount: null,
  }));
}

export async function getOperator(id: string) {
  const [operator, routes] = await Promise.all([
    operatorsApi.get(id),
    routesApi.listPublic({ operator: id, limit: 100 }),
  ]);
  return {
    id: operator.id,
    name: operator.name,
    description: operator.description ?? null,
    city: operator.address?.city ?? null,
    logo: operator.logo ?? null,
    routeCount: routes.meta.total,
    routes: routes.items.map((route) => ({
      from: placeId(route.origin.city),
      to: placeId(route.destination.city),
      fromName: route.origin.city,
      toName: route.destination.city,
      durationMinutes: route.estimatedDurationMinutes,
      price: null,
    })),
  };
}

export async function listStations() {
  const { items } = await stationsApi.listPublic({ limit: 100 });
  return items.map((station) => ({
    id: station.id, name: station.name, city: placeId(station.city), type: station.type,
  }));
}
