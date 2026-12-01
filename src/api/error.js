/** Travelers see the translated message for `code`. `message` is only for developers. */
export class ApiError extends Error {
  constructor(code, message, { fields = {}, ...details } = {}) {
    super(message);
    this.code = code;
    this.fields = fields;
    this.details = details;
  }
}

export const isNotFound = (error) =>
  error.code === 'TRIP_NOT_FOUND' || error.code === 'BOOKING_NOT_FOUND';
