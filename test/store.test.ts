import { describe, expect, test } from 'vitest';
import { makeStore, signedOut } from '../src/store/index.ts';
import { sessionCheckFailed, sessionCheckRetried, userChanged } from '../src/store/slices/authSlice.ts';
import { contactDraftChanged } from '../src/store/slices/bookingSlice.ts';
import type { User } from '../src/types/domain.ts';

const user = (email: string): User => ({
  name: 'Test', email, phone: '', verified: true, role: 'passenger', agencyId: null,
});
const contact = { name: 'Test', phone: '677123456', email: 'a@example.com' };

describe('auth', () => {
  test('the session is unknown until checked, then known', () => {
    const store = makeStore();
    expect(store.getState().auth.user).toBeUndefined();
    store.dispatch(userChanged(user('a@example.com')));
    expect(store.getState().auth.user?.email).toBe('a@example.com');
    store.dispatch(userChanged(null));
    expect(store.getState().auth.user).toBeNull();
  });

  test('a failed check is kept only while the session is still unknown', () => {
    const store = makeStore();
    store.dispatch(sessionCheckFailed({ message: 'offline' }));
    expect(store.getState().auth.error).toEqual({ message: 'offline' });

    store.dispatch(userChanged(user('a@example.com')));
    store.dispatch(sessionCheckFailed({ message: 'offline' }));
    // Still signed in: a lost connection doesn't sign anyone out.
    expect(store.getState().auth.error).toBeNull();
    expect(store.getState().auth.user?.email).toBe('a@example.com');
  });

  test('every user change moves the version on, so slow checks can be ignored', () => {
    const store = makeStore();
    const before = store.getState().auth.version;
    store.dispatch(userChanged(null));
    store.dispatch(userChanged(user('a@example.com')));
    expect(store.getState().auth.version).toBe(before + 2);
  });

  test('retrying starts the check again', () => {
    const store = makeStore();
    store.dispatch(sessionCheckFailed({ message: 'offline' }));
    store.dispatch(sessionCheckRetried());
    expect(store.getState().auth).toMatchObject({ user: undefined, error: null });
  });
});

describe('booking draft', () => {
  test('stays for the same user and is cleared for another', () => {
    const store = makeStore();
    store.dispatch(userChanged(user('a@example.com')));
    store.dispatch(contactDraftChanged(contact));

    store.dispatch(userChanged(user('a@example.com')));
    expect(store.getState().booking.contactDraft).toEqual(contact);

    store.dispatch(userChanged(null));
    store.dispatch(userChanged(user('b@example.com')));
    expect(store.getState().booking.contactDraft).toBeNull();
  });
});

test('signing out clears everything that belongs to the user', () => {
  const store = makeStore();
  store.dispatch(userChanged(user('a@example.com')));
  store.dispatch(contactDraftChanged(contact));
  store.dispatch(signedOut);
  expect(store.getState().auth.user).toBeUndefined();
  expect(store.getState().booking).toEqual({ contactDraft: null, draftOwner: null });
});
