// Zod schemas for forms. Each message is a validation code, like the checks in
// src/domain/validation.ts, so the page shows it in the current language.
import { z } from 'zod';
import { emailError, phoneError } from '../domain/validation.ts';

const text = (min: number, max: number, code: string) =>
  z.string().trim().min(min, code).max(max, code);

/** Matches the backend's POST /operators, with the form's own field names. */
export const applicationSchema = z.object({
  companyName: text(2, 120, 'companyName'),
  email: z.string().refine((value) => !emailError(value), 'email'),
  phone: z.string().refine((value) => !phoneError(value), 'phone'),
  city: text(2, 100, 'city'),
  description: z.string().trim().max(2000, 'description'),
  registrationNumber: z.string().trim().max(100, 'registrationNumber'),
});

export type ApplicationValues = z.infer<typeof applicationSchema>;

const optional = (max: number, code: string) => z.string().trim().max(max, code);
const email = z.string().refine((value) => !emailError(value), 'email');
const phone = z.string().refine((value) => !phoneError(value), 'phone');
const optionalPhone = z.string().refine((value) => !value.trim() || !phoneError(value), 'phone');

/** Matches the backend's PATCH /operators/:id. */
export const companySchema = z.object({
  name: text(2, 120, 'companyName'),
  description: optional(2000, 'description'),
  email,
  phone,
  street: optional(200, 'tooLong'),
  city: text(2, 100, 'city'),
  region: optional(100, 'tooLong'),
  registrationNumber: optional(100, 'registrationNumber'),
  taxId: optional(100, 'tooLong'),
});

export type CompanyValues = z.infer<typeof companySchema>;

/** Matches the backend's POST /stations. Codes are stored in capitals. */
export const stationSchema = z.object({
  name: text(2, 120, 'stationName'),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,20}$/, 'stationCode'),
  type: z.enum(['terminal', 'agency', 'stop'], { error: 'required' }),
  city: text(2, 100, 'city'),
  region: optional(100, 'tooLong'),
  address: optional(300, 'tooLong'),
  phone: optionalPhone,
});

export type StationValues = z.infer<typeof stationSchema>;

/** Matches the backend's POST /operators/:id/staff. */
export const staffSchema = z.object({
  name: text(2, 100, 'name'),
  email,
  phone,
});

export type StaffValues = z.infer<typeof staffSchema>;

/** Matches the backend's POST /admin/operators. */
export const addCompanySchema = z.object({
  companyName: text(2, 120, 'companyName'),
  companyEmail: email,
  companyPhone: phone,
  city: text(2, 100, 'city'),
  registrationNumber: optional(100, 'registrationNumber'),
  ownerName: text(2, 100, 'name'),
  ownerEmail: email,
  ownerPhone: phone,
});

/** Matches the backend's POST /agents. A station can be chosen later. */
export const agentSchema = z.object({
  name: text(2, 100, 'name'),
  email,
  phone,
  employeeId: optional(50, 'tooLong'),
  stationId: z.string(),
});

export type AgentValues = z.infer<typeof agentSchema>;

/**
 * The first error of each field, as the demo's `failOnFields` expects. The demo uses this so its
 * checks are the same as the forms'.
 */
export function fieldCodes(result: z.ZodSafeParseResult<unknown>) {
  const fields: Record<string, string> = {};
  if (result.success) return fields;
  for (const issue of result.error.issues) {
    const name = String(issue.path[0] ?? '');
    if (name) fields[name] ??= issue.message;
  }
  return fields;
}
