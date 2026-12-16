import { config } from '../config.ts';
import type { Contact } from '../types/domain.ts';

// Each check returns an error code, or '' if the value is valid. The messages for these codes are
// under `validation` in the language files, so an error changes language with the rest of the page.

type Text = string | null | undefined;

export const normalizeEmail = (email: Text) => (email ?? '').trim().toLowerCase();

export const emailError = (email: Text) =>
  (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email)) ? '' : 'email');

export const passwordError = (password = '') =>
  (password.length >= config.minPasswordLength && password.length <= config.maxPasswordLength
    ? ''
    : 'passwordLength');

export const nameError = (name: Text) => ((name ?? '').trim().length >= 2 ? '' : 'name');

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
