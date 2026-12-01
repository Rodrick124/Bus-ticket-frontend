export class ApiError extends Error {
  constructor(code, message, { fields = {}, ...details } = {}) {
    super(message);
    this.code = code;
    this.fields = fields;
    this.details = details;
  }
}
