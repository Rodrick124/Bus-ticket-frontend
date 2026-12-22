// The backend answers failures with a status and a message, but no error code. Pages show the
// translated message for an ApiError's `code`, so this picks the code from the status, the path
// and, for a few cases, the message.
import { isAxiosError } from 'axios';
import { ApiError, type FieldErrors } from '../api/error.ts';
import type { ErrorBody, ErrorDetail } from '../types/api.ts';

/** Backend field names that differ from the names the frontend forms use. */
const FIELD_NAMES: Record<string, string> = { fullName: 'name' };

/** The validation code a form shows for each field (see `validation` in src/i18n). */
function codeFor(field: string, status: number) {
  if (status === 409) {
    if (field === 'email') return 'emailUsed';
    if (field === 'phone') return 'phoneUsed';
  }
  if (field === 'email' || field === 'phone' || field === 'name') return field;
  if (field === 'password' || field === 'newPassword') return 'passwordRules';
  if (field === 'currentPassword') return 'currentPassword';
  if (field === 'code') return 'code';
  return 'unknown';
}

export function fieldErrors(errors: ErrorDetail[] = [], status = 422): FieldErrors {
  const fields: FieldErrors = {};
  for (const { field } of errors) {
    if (!field) continue;
    const name = FIELD_NAMES[field] ?? field;
    fields[name] ??= codeFor(name, status);
  }
  return fields;
}

/** An error with no `code`: pages treat it as a connection problem and offer to try again. */
function retryable(message: string, details: Record<string, unknown> = {}) {
  return Object.assign(new Error(message), details);
}

function codeOf(status: number, message: string, path: string, hasFields: boolean) {
  switch (status) {
    case 401:
      return path.endsWith('/auth/login') ? 'BAD_CREDENTIALS' : 'UNAUTHENTICATED';
    case 403:
      if (/verify your email/i.test(message)) return 'UNVERIFIED';
      if (/^your account is/i.test(message)) return 'ACCOUNT_BLOCKED';
      if (/your own account/i.test(message)) return 'OWN_ACCOUNT';
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      if (hasFields) return 'VALIDATION';
      if (/still in use/i.test(message)) return 'IN_USE';
      if (/not uploaded any verification documents/i.test(message)) return 'DOCUMENTS_REQUIRED';
      if (/linked to an operator/i.test(message)) return 'STAFF_ROLE';
      return 'CONFLICT';
    case 413:
      return 'FILE_TOO_LARGE';
    case 423:
      return 'ACCOUNT_LOCKED';
    case 429:
      return 'TOO_MANY_REQUESTS';
    default:
      if (/link is invalid or has expired/i.test(message)) return 'INVALID_LINK';
      return hasFields ? 'VALIDATION' : 'BAD_REQUEST';
  }
}

/** Turns anything a request can throw into an ApiError, or into a retryable Error. */
export function toApiError(error: unknown): Error {
  if (error instanceof ApiError) return error;
  if (!isAxiosError(error)) return error instanceof Error ? error : new Error(String(error));
  if (error.code === 'ERR_CANCELED') {
    return Object.assign(new Error('The request was cancelled.'), { name: 'AbortError' });
  }
  const { response } = error;
  // No answer at all: offline, timed out, or blocked by CORS.
  if (!response) return retryable(error.message);
  const body = (response.data ?? {}) as Partial<ErrorBody>;
  const message = body.message ?? error.message;
  const details = { status: response.status, requestId: body.requestId };
  if (response.status >= 500) return retryable(message, details);
  const fields = fieldErrors(body.errors, response.status);
  const hasFields = Object.keys(fields).length > 0;
  const path = error.config?.url ?? '';
  return new ApiError(codeOf(response.status, message, path, hasFields), message, {
    ...(hasFields && { fields }),
    ...details,
  });
}
