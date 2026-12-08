import { config } from '../config.js';

// Each check returns an error code, or '' if the value is valid. The messages for these codes are
// under `validation` in the language files, so an error changes language with the rest of the page.

export const normalizeEmail = (email) => (email ?? '').trim().toLowerCase();

export const emailError = (email) =>
  (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email)) ? '' : 'email');

export const passwordError = (password = '') =>
  (password.length >= config.minPasswordLength && password.length <= config.maxPasswordLength
    ? ''
    : 'passwordLength');

export const nameError = (name) => ((name ?? '').trim().length >= 2 ? '' : 'name');

export function phoneError(phone) {
  const compact = (phone ?? '').replace(/[\s().-]/g, '');
  const isCameroon = /^(\+?237)?[26]\d{8}$/.test(compact);
  const isInternational = /^\+(?!237)[1-9]\d{7,14}$/.test(compact);
  return isCameroon || isInternational ? '' : 'phone';
}

/** Keep only the fields that have an error. */
export const onlyErrors = (fields) =>
  Object.fromEntries(Object.entries(fields).filter(([, error]) => error));

export const contactErrors = ({ name, phone, email }) =>
  onlyErrors({ name: nameError(name), phone: phoneError(phone), email: emailError(email) });
