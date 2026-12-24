// Opens the real app at an address, with the demo API and its sample accounts. Use it in files that
// start with `// @vitest-environment jsdom`.
import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { vi } from 'vitest';
import { devPassword } from '../../src/api/devAccounts.js';
import { api } from '../../src/api/index.js';
import { App } from '../../src/App.jsx';
import { addDays, localDate } from '../../src/domain/time.ts';
import { createI18n } from '../../src/i18n/translate.js';
import { LanguageProvider } from '../../src/state/language.tsx';
import { SessionProvider } from '../../src/state/session.tsx';
import { signedOut, store } from '../../src/store/index.ts';
import type { Trip } from '../../src/types/domain.ts';

export const DB_KEY = 'transpohub.preview.v2';
export const { t, formatMoney } = createI18n('en');

/** The demo waits 250 ms per request, and pages load their own file first. */
export const SLOW = { timeout: 8000 };

// What jsdom lacks.
let isWide = true;
window.matchMedia = (query) => ({
  matches: isWide, media: query, addEventListener() {}, removeEventListener() {},
}) as unknown as MediaQueryList;
window.scrollTo = () => {};
Element.prototype.scrollIntoView = () => {};
HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.open = false;
  this.dispatchEvent(new Event('close'));
};

/** Whether media queries match, as on a wide screen. */
export const setWide = (value: boolean) => { isWide = value; };

/** Call it before each test. */
export function resetApp() {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('transpohub.language', 'en');
  store.dispatch(signedOut);
  setWide(true);
  vi.restoreAllMocks();
}

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}
export const where = () => screen.getByTestId('where').textContent;

/** Opens an address. `state` is what the page before it passed along. */
export function openApp(path: string, state?: unknown) {
  const [pathname, search = ''] = path.split('?');
  const result = render(
    <MemoryRouter
      useTransitions={false}
      initialEntries={[{ pathname, search: search && `?${search}`, state }]}
    >
      <LanguageProvider>
        <SessionProvider><App /><Where /></SessionProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );
  return { ...result, user: userEvent.setup() };
}

export const signIn = (name: 'traveler' | 'agency' | 'agent' | 'admin' | 'superadmin') =>
  api.login({ email: `${name}@example.com`, password: devPassword });

export const searchPath = (days = 3, passengers = 1) =>
  `/trips?from=douala&to=yaounde&date=${addDays(localDate(), days)}&passengers=${passengers}`;

/** A sample trip in three days, and its free seats. */
export async function sampleTrip() {
  const [trip] = await api.searchTrips!({
    from: 'douala', to: 'yaounde', date: addDays(localDate(), 3), passengers: 1,
  }) as Trip[];
  const free = trip!.seats!.filter((seat) => seat.status === 'free').map((seat) => seat.id);
  return { trip: trip!, free };
}

export const holdSeats = (trip: Trip, seats: string[]) =>
  api.holdSeats!({ tripId: trip.id, seats, from: trip.from.id, to: trip.to.id });

/** Books seats for the signed-in demo traveler. */
export async function book(count = 1) {
  const { trip, free } = await sampleTrip();
  const seats = free.slice(0, count);
  const hold = await holdSeats(trip, seats);
  const subtotal = Math.round(trip.seatPrice * count);
  const names = ['Ama Test', 'Ben Test', 'Eve Test'];
  const request = {
    tripId: trip.id,
    seats,
    contact: { name: 'Ama Test', phone: '677123456', email: 'ama@example.com' },
    passengers: seats.map((seat, index) => ({ seat, name: names[index]! })),
    paymentChoice: 'agency',
    holdId: hold.holdId,
    expectedTotal: subtotal + Math.round(subtotal * trip.feeRate),
  };
  return api.createBooking!(request, crypto.randomUUID());
}

/** A request that failed on the way, which has no code. */
export const offline = () => Promise.reject(new TypeError('Network Error'));
