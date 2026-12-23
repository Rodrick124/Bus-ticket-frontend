// @vitest-environment jsdom
// Menus on phones, crashes and pages whose file does not load.
import { act, render, screen, within } from '@testing-library/react';
import { Suspense } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { ErrorBoundary } from '../src/components/ErrorBoundary.jsx';
import { lazyPage, loadPage } from '../src/components/lazyPage.ts';
import { LanguageProvider } from '../src/state/language.tsx';
import {
  openApp, resetApp, signIn, SLOW, t, where,
} from './helpers/app.tsx';

beforeEach(resetApp);

const menuButton = () => screen.getByRole('button', { name: t('common.menu') });

test('the public menu opens, closes with Escape and closes after a choice', async () => {
  const { user } = openApp('/help');
  expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
  await user.click(menuButton());
  expect(menuButton()).toHaveAttribute('aria-expanded', 'true');
  await user.keyboard('{Escape}');
  expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
  expect(menuButton()).toHaveFocus();
  await user.click(menuButton());
  await user.click(within(screen.getByRole('navigation', { name: t('common.mainNav') }))
    .getByRole('link', { name: t('common.about') }));
  expect(where()).toBe('/about');
  expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
  // Screen readers start at the new page's content.
  expect(screen.getByRole('main')).toHaveFocus();
});

test('a page whose file is still on its way says that it is loading', async () => {
  await signIn('traveler');
  const { user } = openApp('/passenger/help');
  const menu = await screen.findByRole('navigation', { name: t('passenger.nav') }, SLOW);
  await user.click(within(menu).getByRole('link', { name: t('passenger.settings') }));
  expect(where()).toBe('/passenger/settings');
  expect(screen.getByText(t('common.loading'))).toBeInTheDocument();
  expect(await screen.findByRole('heading', { level: 1, name: t('passenger.settings') }, SLOW))
    .toBeInTheDocument();
});

test('the dashboard menu opens on a phone, and its small form is remembered', async () => {
  await signIn('traveler');
  const { user, unmount } = openApp('/passenger/help');
  await screen.findByRole('navigation', { name: t('passenger.nav') }, SLOW);
  await user.click(menuButton());
  expect(menuButton()).toHaveAttribute('aria-expanded', 'true');
  await user.click(screen.getByRole('button', { name: t('common.shrinkMenu') }));
  unmount();
  openApp('/passenger/help');
  expect(await screen.findByRole('button', { name: t('common.widenMenu') }, SLOW)).toBeInTheDocument();
});

test('losing the connection is announced', () => {
  openApp('/help');
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => { window.dispatchEvent(new Event('offline')); });
  expect(screen.getByText(t('common.offline'))).toBeInTheDocument();
  online.mockReturnValue(true);
  act(() => { window.dispatchEvent(new Event('online')); });
  expect(screen.queryByText(t('common.offline'))).toBeNull();
});

test('an unknown address says so', () => {
  openApp('/no-such-page');
  expect(screen.getByRole('heading', { name: t('notFound.title') })).toBeInTheDocument();
});

const gone = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));

test('a page file from an older release reloads the site once, then reports the problem', async () => {
  const reload = vi.fn();
  loadPage(gone, reload);
  await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  await expect(loadPage(gone, reload)).rejects.toThrow('Failed to fetch');
  expect(reload).toHaveBeenCalledOnce();
});

test('without a connection a reload would not help, so there is none', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const reload = vi.fn();
  await expect(loadPage(gone, reload)).rejects.toThrow('Failed to fetch');
  expect(reload).not.toHaveBeenCalled();
});

test('a page that cannot load shows a way out, never a blank page', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const Broken = lazyPage(gone as () => Promise<{ Page: () => null }>, 'Page');
  render(
    <LanguageProvider>
      <ErrorBoundary><Suspense fallback="loading"><Broken /></Suspense></ErrorBoundary>
    </LanguageProvider>,
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(t('crash.title'));
  expect(screen.getByRole('button', { name: t('crash.reload') })).toBeInTheDocument();
});
