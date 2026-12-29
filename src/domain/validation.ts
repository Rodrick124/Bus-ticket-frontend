import { config } from '../config.ts';
import type { Contact } from '../types/domain.ts';

// Each check returns an error code, or '' if the value is valid. The messages for these codes are
// under `validation` in the language files, so an error changes language with the rest of the page.

type Text = string | null | undefined;

export const normalizeEmail = (email: Text) => (email ?? '').trim().toLowerCase();

export const emailError = (email: Text) =>
  (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email)) ? '' : 'email');

/**
 * The backend's rule. Its limit is in bytes, because bcrypt reads only the first 72, so a
 * password with accented letters can be shorter in characters.
 */
export function passwordError(password = '') {
  const bytes = new TextEncoder().encode(password).length;
  const fits = password.length >= config.minPasswordLength && bytes <= config.maxPasswordLength;
  // Like the backend, only A to Z counts as a letter.
  return fits && /[A-Za-z]/.test(password) && /\d/.test(password) ? '' : 'passwordRules';
}

export const nameError = (name: Text) => ((name ?? '').trim().length >= 2 ? '' : 'name');

/** Optional. The backend's rule for ID card and passport numbers. */
export const idNumberError = (id: Text) =>
  (/^[A-Za-z0-9\- /]{0,30}$/.test((id ?? '').trim()) ? '' : 'idNumber');

/** By the name of each field, `id-` and the seat. */
export const idErrors = (seats: string[], ids: Record<string, string>) =>
  onlyErrors(Object.fromEntries(seats.map((seat) => [`id-${seat}`, idNumberError(ids[seat])])));

export function phoneError(phone: Text) {
  const compact = (phone ?? '').replace(/[\s().-]/g, '');
  const isCameroon = /^(\+?237)?[26]\d{8}$/.test(compact);
  const isInternational = /^\+(?!237)[1-9]\d{7,14}$/.test(compact);
  return isCameroon || isInternational ? '' : 'phone';
}

/** Keep only the fields that have an error. */
export const onlyErrors = (fields: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(fields).filter(([, error]) => error)) as Record<string, string>;

export const contactErrors = ({ name, phone, email }: Partial<Contact>) =>
  onlyErrors({ name: nameError(name), phone: phoneError(phone), email: emailError(email) });

/** At the counter, customers can leave out their email. */
export function customerErrors(contact: Partial<Contact>) {
  const { email, ...errors } = contactErrors(contact);
  return contact.email?.trim() && email ? { ...errors, email } : errors;
}
