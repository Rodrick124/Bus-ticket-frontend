import { useCallback, useEffect, type ReactNode } from 'react';
import { Provider } from 'react-redux';
import { api } from '../api/index.js';
import {
  signedOut, store, useAppDispatch, useAppSelector,
} from '../store/index.ts';
import { checkSession, sessionCheckRetried, userChanged } from '../store/slices/authSlice.ts';
import { contactDraftChanged } from '../store/slices/bookingSlice.ts';
import type { Contact, User } from '../types/domain.ts';

/** Checks the session on start, and again when the user comes back to the tab or reconnects. */
function SessionWatcher({ children }: { children: ReactNode }) {
  const dispatch = useAppDispatch();
  useEffect(() => {
    // In case they signed in or out in another tab.
    const checkIfVisible = () => {
      if (document.visibilityState === 'visible') dispatch(checkSession());
    };
    dispatch(checkSession());
    window.addEventListener('focus', checkIfVisible);
    window.addEventListener('online', checkIfVisible);
    return () => {
      window.removeEventListener('focus', checkIfVisible);
      window.removeEventListener('online', checkIfVisible);
    };
  }, [dispatch]);
  return children;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  return (
    <Provider store={store}>
      <SessionWatcher>{children}</SessionWatcher>
    </Provider>
  );
}

export function useSession() {
  const dispatch = useAppDispatch();
  const { user, error } = useAppSelector((state) => state.auth);
  const contactDraft = useAppSelector((state) => state.booking.contactDraft);

  // Stable, because hooks.js lists it as an effect dependency.
  const setUser = useCallback((next: User | null) => dispatch(userChanged(next)), [dispatch]);
  const setContactDraft = useCallback(
    (draft: Contact | null) => dispatch(contactDraftChanged(draft)),
    [dispatch],
  );

  function retry() {
    dispatch(sessionCheckRetried());
    dispatch(checkSession());
  }

  async function signOut({ everywhere = false } = {}) {
    await (everywhere ? api.logoutAll() : api.logout());
    dispatch(signedOut);
    // A full page load also clears any data pages have loaded.
    window.location.assign('/');
  }

  /** Passengers only. Ends like signing out, because the session is gone too. */
  async function deleteAccount(currentPassword: string) {
    await api.deleteAccount(currentPassword);
    dispatch(signedOut);
    window.location.assign('/');
  }

  return {
    user,
    error,
    loading: user === undefined && !error,
    retry,
    setUser,
    signOut,
    deleteAccount,
    contactDraft,
    setContactDraft,
  };
}
