// The backend answers most failures with a status and a message, but no error code. Pages show the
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

/** A few bookings errors do have a code, on one of the `errors`. */
const hasCode = (errors: ErrorDetail[] | undefined, code: string) =>
  Boolean(errors?.some((item) => item.code === code));

/** Problems with trips, seats, bookings and payments that the pages explain or act on. */
function bookingCode(status: number, message: string, path: string, errors?: ErrorDetail[]) {
  if (status === 409) {
    if (hasCode(errors, 'SEAT_UNAVAILABLE')) return 'SEATS_TAKEN';
    if (hasCode(errors, 'PAYMENT_IN_PROGRESS')) return 'PAYMENT_IN_PROGRESS';
    if (hasCode(errors, 'UNPAID_LIMIT')) return 'UNPAID_LIMIT';
    if (/^seats cannot be reserved|sales for this trip have closed/i.test(message)) return 'BOOKING_CLOSED';
    if (/seats are already booked/i.test(message)) return 'ALREADY_BOOKED';
    if (/seat lock/i.test(message)) return 'HOLD_EXPIRED';
    if (/payment deadline has passed/i.test(message)) return 'PAYMENT_CLOSED';
    if (/nothing to pay/i.test(message)) return 'INVALID_STATUS';
    if (/online until .* before departure/i.test(message)) return 'CANCEL_CLOSED';
    if (hasCode(errors, 'BUS_OVERLAP')) return 'BUS_BUSY';
    if (hasCode(errors, 'SEATS_MISSING')) return 'SEATS_MISSING';
    if (/bookable seats but/i.test(message)) return 'BUS_TOO_SMALL';
    if (/^too early: a trip/i.test(message)) return 'TRIP_TOO_EARLY';
    if (/trip cannot become|the trip is \w+$|^the trip is/i.test(message)) return 'TRIP_STATUS';
    if (/route with the same origin/i.test(message)) return 'ROUTE_EXISTS';
    if (/already boarded with this ticket/i.test(message)) return 'ALREADY_BOARDED';
    if (/at most \d+ images/i.test(message)) return 'PHOTO_LIMIT';
    if (/^only pending bookings/i.test(message)) return 'INVALID_STATUS';
    if (/already belongs to another agency/i.test(message)) return 'MERCHANT_TAKEN';
    if (/^the agency owes .* this settlement is for/i.test(message)) return 'SETTLEMENT_TOO_HIGH';
  }
  if (hasCode(errors, 'ACCOUNT_HAS_BOOKING')) return 'ACCOUNT_HAS_BOOKING';
  if (hasCode(errors, 'ACCOUNT_HAS_PAYMENT')) return 'ACCOUNT_HAS_PAYMENT';
  if (hasCode(errors, 'ACCOUNT_HAS_REFUND')) return 'ACCOUNT_HAS_REFUND';
  if (hasCode(errors, 'ACCOUNT_HAS_APPLICATION')) return 'ACCOUNT_HAS_APPLICATION';
  if (path.startsWith('/seat-locks/') && status === 404) return 'HOLD_EXPIRED';
  if (/seat lock token/i.test(message)) return 'HOLD_EXPIRED';
  if (/^trip not found|^this trip does not serve/i.test(message)) return 'TRIP_NOT_FOUND';
  if (status === 404 && /^booking not found/i.test(message)) return 'BOOKING_NOT_FOUND';
  if (status === 422 && /payments are not available$/i.test(message)) return 'METHOD_UNAVAILABLE';
  if (hasCode(errors, 'NO_MERCHANT_ACCOUNT')) return 'METHOD_NOT_ACCEPTED';
  if (/did not accept these credentials/i.test(message)) return 'CREDENTIALS_REFUSED';
  return null;
}

function codeOf(status: number, message: string, path: string, hasFields: boolean) {
  switch (status) {
    case 401:
      return path.endsWith('/auth/login') ? 'BAD_CREDENTIALS' : 'UNAUTHENTICATED';
    case 403:
      if (/verify your email/i.test(message)) return 'UNVERIFIED';
      if (/^your account is/i.test(message)) return 'ACCOUNT_BLOCKED';
      if (/^your operator account is/i.test(message)) return 'COMPANY_INACTIVE';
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
  const booking = bookingCode(response.status, message, path, body.errors);
  const seats = body.errors?.flatMap((item) => /^Seat (\S+) is taken/.exec(item.message)?.[1] ?? []);
  return new ApiError(booking ?? codeOf(response.status, message, path, hasFields), message, {
    ...(hasFields && !booking && { fields }),
    ...(booking === 'SEATS_TAKEN' && { seats }),
    ...details,
  });
}
