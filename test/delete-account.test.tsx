// @vitest-environment jsdom
// A passenger deletes their account in the demo, opened in the real app.
import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import {
  book, DB_KEY, openApp, resetApp, signIn, SLOW, t,
} from './helpers/app.tsx';

const saved = () => JSON.parse(localStorage.getItem(DB_KEY)!);

beforeEach(resetApp);

async function openDialog() {
  const { user } = openApp('/passenger/settings');
  await user.click(await screen.findByRole('button', { name: t('deleteAccount.open') }, SLOW));
  const dialog = screen.getByRole('dialog', { name: t('deleteAccount.confirmTitle') });
  return { user, dialog, confirm: within(dialog).getByRole('button', { name: t('deleteAccount.confirm') }) };
}

test('asks for the password, then removes the account and its details', async () => {
  await signIn('traveler');
  const id = saved().sessionUserId;
  // jsdom can't open another page; it only complains.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { user, dialog, confirm } = await openDialog();
  await user.click(confirm);
  expect(within(dialog).getByText(t('validation.password'))).toBeInTheDocument();
  expect(saved().sessionUserId).toBe(id);
  await user.type(within(dialog).getByLabelText(t('deleteAccount.password')), 'a long password 2026');
  await user.click(confirm);
  await waitFor(() => expect(saved().sessionUserId).toBeNull(), SLOW);
  expect(saved().users.some((item: { id: string }) => item.id === id)).toBe(false);
});

test('waits for a coming trip', async () => {
  await signIn('traveler');
  await book();
  const { user, dialog, confirm } = await openDialog();
  await user.type(within(dialog).getByLabelText(t('deleteAccount.password')), 'a long password 2026');
  await user.click(confirm);
  expect(await within(dialog).findByText(t('apiError.ACCOUNT_HAS_BOOKING'), {}, SLOW)).toBeInTheDocument();
  expect(saved().sessionUserId).not.toBeNull();
});

test('is not offered to staff', async () => {
  await signIn('agency');
  openApp('/passenger/settings');
  expect(await screen.findByRole('button', { name: t('settings.signOutAll') }, SLOW)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: t('deleteAccount.open') })).toBeNull();
});
