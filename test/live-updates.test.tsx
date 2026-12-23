// @vitest-environment jsdom
// How pages react to live updates.
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { Toaster } from 'sonner';
import {
  afterEach, beforeEach, expect, test, vi,
} from 'vitest';
import { useLoad } from '../src/hooks.js';
import en from '../src/i18n/en.js';
import { followDemoData, realtime } from '../src/services/realtime.ts';
import { LanguageProvider } from '../src/state/language.tsx';
import { RealtimeWatcher } from '../src/state/realtime.tsx';
import { SessionProvider } from '../src/state/session.tsx';
import type { LiveUpdates } from '../src/types/realtime.ts';

const ROOM = `trip:${'a'.repeat(24)}`;
const seats = { type: 'seats:changed', data: {} } as never;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const send = (event: never) => act(async () => { realtime.emit(event); });

let loader: ReturnType<typeof vi.fn<() => Promise<number>>>;
function Page({ live, refresh }: { live?: LiveUpdates; refresh?: boolean }) {
  const { data } = useLoad('page', loader, { live, refresh });
  return <p>{`Loaded ${data ?? 'nothing'}`}</p>;
}
async function open(props: { live?: LiveUpdates; refresh?: boolean }) {
  const result = render(<SessionProvider><Page {...props} /></SessionProvider>);
  await wait(10);
  expect(screen.getByText('Loaded 1')).toBeInTheDocument();
  return result;
}

beforeEach(() => {
  vi.useFakeTimers();
  let count = 0;
  loader = vi.fn(async () => { count += 1; return count; });
});
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

test('loads again on the events it asked for, and no others', async () => {
  await open({ live: { events: ['seats:changed'] } });
  await send({ type: 'booking:updated', data: {} } as never);
  await wait(10_000);
  expect(loader).toHaveBeenCalledTimes(1);
  await send(seats);
  await wait(400);
  expect(screen.getByText('Loaded 2')).toBeInTheDocument();
});

test('a burst of events is one or two requests, and the last change is never missed', async () => {
  await open({ live: { events: ['seats:changed'] } });
  for (let index = 0; index < 10; index += 1) {
    await send(seats);
    await wait(100);
  }
  await wait(10_000);
  expect(loader).toHaveBeenCalledTimes(3);
});

test('an event during a request asks once more afterwards', async () => {
  await open({ live: { events: ['seats:changed'] } });
  let finish = (_: number) => {};
  loader.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await send(seats);
  await wait(400);
  expect(loader).toHaveBeenCalledTimes(2);
  await send(seats);
  await act(async () => finish(20));
  expect(screen.getByText('Loaded 20')).toBeInTheDocument();
  await wait(6000);
  expect(loader).toHaveBeenCalledTimes(3);
});

test('refreshing pages load again after a reconnection; fixed ones never do', async () => {
  const { unmount } = await open({ refresh: true });
  await send({ type: 'resync' } as never);
  await wait(400);
  expect(loader).toHaveBeenCalledTimes(2);
  unmount();
  await send({ type: 'resync' } as never);
  await wait(400);
  expect(loader).toHaveBeenCalledTimes(2);

  loader = vi.fn(async () => 1);
  await open({});
  await send({ type: 'resync' } as never);
  await wait(400);
  expect(loader).toHaveBeenCalledTimes(1);
});

test('follows its rooms, also those that depend on the data, until it closes', async () => {
  const release = vi.fn();
  const join = vi.spyOn(realtime, 'join').mockReturnValue(release);
  const { unmount } = await open({ live: { events: [], rooms: (data: number) => (data ? [ROOM] : []) } });
  expect(join).toHaveBeenCalledExactlyOnceWith(ROOM);
  expect(release).not.toHaveBeenCalled();
  unmount();
  expect(release).toHaveBeenCalledOnce();
});

test('a change to the demo’s data in another tab counts as an update', () => {
  const emit = vi.fn();
  const stop = followDemoData('demo', { emit });
  window.dispatchEvent(new StorageEvent('storage', { key: 'other' }));
  expect(emit).not.toHaveBeenCalled();
  window.dispatchEvent(new StorageEvent('storage', { key: 'demo' }));
  stop();
  window.dispatchEvent(new StorageEvent('storage', { key: 'demo' }));
  expect(emit).toHaveBeenCalledExactlyOnceWith({ type: 'changed' });
});

test('announces new notifications, one at a time, and warnings for admins', async () => {
  render(
    <MemoryRouter>
      <LanguageProvider>
        <SessionProvider><RealtimeWatcher /><Toaster /></SessionProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );
  const notify = (type: string) => send({
    type: 'notification:new', data: { id: type, type, body: '', createdAt: '2026-12-22T10:00:00Z' },
  } as never);
  await notify('payment_successful');
  await notify('ticket_issued');
  await wait(500);
  expect(screen.getByText(en.notificationTitle.ticketReady)).toBeInTheDocument();
  expect(screen.queryByText(en.notificationTitle.paid)).not.toBeInTheDocument();
  await send({
    type: 'alert', data: { kind: 'refund_failed', message: 'Refund 12 failed', data: {}, at: '1' },
  } as never);
  await wait(500);
  expect(screen.getByText(en.alertTitle.refund_failed)).toBeInTheDocument();
  expect(screen.getByText('Refund 12 failed')).toHaveAttribute('lang', 'en');
});
