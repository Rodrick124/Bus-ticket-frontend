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
