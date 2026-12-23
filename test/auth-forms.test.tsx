// @vitest-environment jsdom
// Signing in, creating an account and choosing a new password, as people see them.
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { ApiError } from '../src/api/error.ts';
import { api } from '../src/api/index.js';
import {
  offline, openApp, resetApp, SLOW, t, where,
} from './helpers/app.tsx';

beforeEach(resetApp);

const email = () => screen.getByLabelText(t('auth.email'));
const password = () => screen.getByLabelText(t('auth.password'));
// The header has a link with the same name.
const submit = () => screen.getByRole('button', { name: t('common.signIn') });

test('sign in: empty fields are named, and the first one gets the focus', async () => {
  const login = vi.spyOn(api, 'login');
  const { user } = openApp('/sign-in');
  await user.click(submit());
  expect(email()).toHaveFocus();
  expect(email()).toHaveAccessibleDescription(t('validation.email'));
  expect(email()).toBeInvalid();
  expect(password()).toHaveAccessibleDescription(t('validation.password'));
  expect(login).not.toHaveBeenCalled();
  // Typing clears that field's error only.
  await user.type(email(), 'a');
  expect(email()).not.toHaveAccessibleDescription(t('validation.email'));
  expect(password()).toBeInvalid();
});

test('sign in: a wrong password is explained, and what was typed stays', async () => {
  vi.spyOn(api, 'login').mockRejectedValue(new ApiError('BAD_CREDENTIALS', 'No'));
  const { user } = openApp('/sign-in');
  await user.type(email(), 'ama@example.com');
  await user.type(password(), 'wrong-password-1{Enter}');
  expect(await screen.findByRole('alert')).toHaveTextContent(t('apiError.BAD_CREDENTIALS'));
  expect(email()).toHaveValue('ama@example.com');
  expect(submit()).toBeEnabled();
});

test('sign in: a lost connection can be tried again', async () => {
  vi.spyOn(api, 'login').mockImplementationOnce(offline);
  const { user } = openApp('/sign-in?next=%2Fhelp');
  await user.type(email(), 'traveler@example.com');
  await user.type(password(), 'transpohub-dev-2026');
  await user.click(submit());
  expect(await screen.findByRole('alert')).toHaveTextContent(t('auth.requestFailed'));
  await user.click(submit());
  // The address they came from.
  await waitFor(() => expect(where()).toBe('/help'), SLOW);
});

test('sign in: the button waits for the answer, so nothing is sent twice', async () => {
  let answer = (_: unknown) => {};
  const login = vi.spyOn(api, 'login')
    .mockImplementation(() => new Promise((resolve) => { answer = resolve as typeof answer; }));
  const { user } = openApp('/sign-in');
  await user.type(email(), 'ama@example.com');
  await user.type(password(), 'a-password-1');
  await user.click(submit());
  const busy = screen.getByRole('button', { name: t('auth.signingIn') });
  expect(busy).toBeDisabled();
  await user.type(password(), '{Enter}');
  expect(login).toHaveBeenCalledOnce();
  answer({
    name: 'Ama', email: 'ama@example.com', phone: '', verified: true, role: 'passenger', agencyId: null,
  });
  await waitFor(() => expect(where()).toBe('/passenger/dashboard'), SLOW);
});

test('register: the password rule is checked before anything is sent', async () => {
  const register = vi.spyOn(api, 'register');
  const { user } = openApp('/register');
  await user.type(email(), 'new@example.com');
  await user.type(password(), 'onlyletters');
  await user.click(screen.getByRole('button', { name: t('common.createAccount') }));
  expect(password()).toHaveFocus();
  expect(password()).toHaveAccessibleDescription(
    expect.stringContaining(t('validation.passwordRules')),
  );
  expect(register).not.toHaveBeenCalled();
});

test('register: the new account is verified with a click, then opens its dashboard', async () => {
  const { user } = openApp('/register');
  await user.type(email(), 'new@example.com');
  await user.type(password(), 'a-password-1');
  await user.click(screen.getByRole('button', { name: t('common.createAccount') }));
  await user.click(await screen.findByRole('link', { name: t('auth.openLink') }, SLOW));
  await user.click(screen.getByRole('button', { name: t('auth.verify') }));
  await waitFor(() => expect(where()).toBe('/passenger/dashboard'), SLOW);
});

test('verify email: a used link offers a new one', async () => {
  vi.spyOn(api, 'verifyEmail').mockRejectedValue(new ApiError('INVALID_LINK', 'No'));
  const { user } = openApp('/verify-email?token=old');
  await user.click(screen.getByRole('button', { name: t('auth.verify') }));
  expect(await screen.findByRole('alert')).toHaveTextContent(t('apiError.INVALID_LINK'));
  await user.click(screen.getByRole('button', { name: t('auth.newLink') }));
  expect(await screen.findByRole('button', { name: t('auth.sendNewLink') }, SLOW)).toBeEnabled();
});

test('forgotten password: the answer does not say whether the account exists', async () => {
  vi.spyOn(api, 'forgotPassword').mockResolvedValue({ previewToken: null });
  const { user } = openApp('/forgot-password');
  await user.type(email(), 'nobody@example.com');
  await user.click(screen.getByRole('button', { name: t('auth.sendReset') }));
  expect(await screen.findByText(t('auth.resetSent'))).toBeInTheDocument();
});

test('a reset address without its code goes back to asking for a link', async () => {
  openApp('/reset-password');
  await waitFor(() => expect(where()).toBe('/forgot-password'));
});
