/** Field name → validation code, such as `{ email: 'email' }`. See domain/validation.ts. */
export type FieldErrors = Record<string, string>;

/** Travelers see the translated message for `code`. `message` is only for developers. */
export class ApiError extends Error {
  code: string;
  fields: FieldErrors;
  details: Record<string, unknown>;

  constructor(
    code: string,
    message: string,
    { fields = {}, ...details }: { fields?: FieldErrors } & Record<string, unknown> = {},
  ) {
    super(message);
    this.code = code;
    this.fields = fields;
    this.details = details;
  }
}

/** Errors from requests: an ApiError, or a connection failure without a `code`. */
export type RequestError = Error & { code?: string };

export const isNotFound = (error: RequestError) =>
  error.code === 'TRIP_NOT_FOUND' || error.code === 'BOOKING_NOT_FOUND';
