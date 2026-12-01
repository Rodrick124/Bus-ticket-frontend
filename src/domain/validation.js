import { config } from '../config.js';

export const normalizeEmail = (email) => (email ?? '').trim().toLowerCase();

export const emailError = (email) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email))
    ? ''
    : 'Enter an email address like name@example.com.';

export const passwordError = (password = '') =>
  password.length >= config.minPasswordLength && password.length <= config.maxPasswordLength
    ? ''
    : `Use ${config.minPasswordLength} to ${config.maxPasswordLength} characters.`;

export const nameError = (name) =>
  (name ?? '').trim().length >= 2 ? '' : 'Enter a full name.';

export function phoneError(phone) {
  const compact = (phone ?? '').replace(/[\s().-]/g, '');
  const isCameroon = /^(\+?237)?[26]\d{8}$/.test(compact);
  const isInternational = /^\+(?!237)[1-9]\d{7,14}$/.test(compact);
  return isCameroon || isInternational
    ? ''
    : 'Enter a 9-digit Cameroon number, or include the country code.';
}

/** Keep only the fields that have an error message. */
export const onlyErrors = (fields) =>
  Object.fromEntries(Object.entries(fields).filter(([, message]) => message));

export const contactErrors = ({ name, phone, email }) =>
  onlyErrors({ name: nameError(name), phone: phoneError(phone), email: emailError(email) });
