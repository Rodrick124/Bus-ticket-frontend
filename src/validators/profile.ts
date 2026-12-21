// The profile, password and phone-code forms. Each message is a validation code; see operator.ts.
import { z } from 'zod';
import {
  emailError, nameError, normalizeEmail, passwordError, phoneError,
} from '../domain/validation.ts';
import type { User } from '../types/domain.ts';

const compact = (phone: string) => phone.replace(/[\s().-]/g, '');

/** A new email or phone needs the current password, and must be verified again. */
export const needsPassword = (
  form: { email: string; phone: string },
  user: Pick<User, 'email' | 'phone'>,
) => normalizeEmail(form.email) !== normalizeEmail(user.email)
  || compact(form.phone) !== compact(user.phone ?? '');

export const profileSchema = (user: Pick<User, 'email' | 'phone'>) => z.object({
  name: z.string().refine((value) => !nameError(value), 'name'),
  email: z.string().refine((value) => !emailError(value), 'email'),
  phone: z.string().refine((value) => !phoneError(value), 'phone'),
  currentPassword: z.string(),
}).refine((form) => !needsPassword(form, user) || form.currentPassword, {
  message: 'password', path: ['currentPassword'],
});

export type ProfileValues = z.infer<ReturnType<typeof profileSchema>>;

export const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'password'),
  newPassword: z.string().refine((value) => !passwordError(value), 'passwordRules'),
  repeatPassword: z.string(),
})
  .refine((form) => form.newPassword !== form.currentPassword, {
    message: 'samePassword', path: ['newPassword'],
  })
  .refine((form) => form.newPassword === form.repeatPassword, {
    message: 'repeatPassword', path: ['repeatPassword'],
  });

export type PasswordValues = z.infer<typeof passwordSchema>;

export const codeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'code'),
});

export type CodeValues = z.infer<typeof codeSchema>;
