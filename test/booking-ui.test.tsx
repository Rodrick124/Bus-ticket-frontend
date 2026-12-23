// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Provider } from 'react-redux';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { BookingSteps } from '../src/components/BookingSteps.tsx';
import { HoldTimer } from '../src/components/HoldTimer.tsx';
import { LanguageProvider } from '../src/state/language.tsx';
import { store } from '../src/store/index.ts';

const inEnglish = (children: ReactNode) => {
  localStorage.setItem('transpohub.language', 'en');
  return render(<Provider store={store}><LanguageProvider>{children}</LanguageProvider></Provider>);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-17T10:00:00.000Z'));
});
afterEach(() => vi.useRealTimers());

test('the hold counts down, warns near the end, and ends once', () => {
  const onExpire = vi.fn();
  inEnglish(
    <HoldTimer expiresAt="2026-12-17T10:02:05.000Z" seatCount={2} onExpire={onExpire} />,
  );
  const timer = screen.getByRole('timer');
  expect(timer).toHaveTextContent('2:05');
  expect(screen.getByText(/Your seats are held for/)).toBeInTheDocument();

  act(() => { vi.advanceTimersByTime(5000); });
  expect(timer).toHaveTextContent('2:00');
  // Screen readers hear a warning at two minutes, not every second.
  expect(screen.getByRole('status')).toHaveTextContent('2 minutes left to finish');
  act(() => { vi.advanceTimersByTime(10_000); });
  expect(screen.getByRole('status')).toHaveTextContent('');

  act(() => { vi.advanceTimersByTime(120_000); });
  expect(timer).toHaveTextContent('0:00');
  expect(onExpire).toHaveBeenCalledTimes(1);
  act(() => { vi.advanceTimersByTime(5000); });
  expect(onExpire).toHaveBeenCalledTimes(1);
});

test('a hold that has already run out ends at once', () => {
  const onExpire = vi.fn();
  inEnglish(
    <HoldTimer expiresAt="2026-12-17T09:59:00.000Z" seatCount={1} onExpire={onExpire} />,
  );
  expect(onExpire).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('timer')).toHaveTextContent('0:00');
});

test('near the end, the passenger can ask for more time', async () => {
  const onExtend = vi.fn(async () => {});
  const timer = (expiresAt: string) => (
    <HoldTimer expiresAt={expiresAt} seatCount={1} onExpire={() => {}} onExtend={onExtend} />);
  const { unmount } = inEnglish(timer('2026-12-17T10:05:00.000Z'));
  expect(screen.queryByRole('button')).toBeNull();
  unmount();
  inEnglish(timer('2026-12-17T10:01:30.000Z'));
  await act(async () => screen.getByRole('button', { name: 'I need more time' }).click());
  expect(onExtend).toHaveBeenCalledTimes(1);
});

test('the booking steps mark the current step and the finished ones', () => {
  inEnglish(<BookingSteps current="payment" />);
  const nav = screen.getByRole('navigation', { name: 'Booking steps' });
  expect(nav.querySelector('[aria-current="step"]')).toHaveTextContent('Payment');
  expect(screen.getAllByText('(completed)')).toHaveLength(2);
});
