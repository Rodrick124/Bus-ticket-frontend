import {
  createContext, use, useCallback, useEffect, useRef, useState,
} from 'react';
import { api } from '../api/index.js';

const SessionContext = createContext(null);

export function SessionProvider({ children }) {
  // `user` is undefined until the first check finishes, and null when signed out.
  const [session, setSession] = useState({ user: undefined, error: null });
  // Kept in memory only, so contact details survive going back to choose another seat.
  const [contactDraft, setContactDraft] = useState(null);
  const version = useRef(0);
  const lastEmail = useRef(null);

  const setUser = useCallback((user) => {
    version.current += 1;
    if (user) {
      // Never show one traveler's contact details to another.
      if (lastEmail.current && lastEmail.current !== user.email) setContactDraft(null);
      lastEmail.current = user.email;
    }
    setSession({ user, error: null });
  }, []);

  const checkSession = useCallback(async () => {
    // Ignore this check if the traveler signs in or out before it finishes.
    const started = version.current;
    try {
      const user = await api.me();
      if (started === version.current) setUser(user);
    } catch (error) {
      if (started !== version.current) return;
      if (error.code === 'UNAUTHENTICATED') setUser(null);
      // A failed check doesn't mean the traveler is signed out, so keep what we know.
      else setSession((current) => (current.user === undefined ? { ...current, error } : current));
    }
  }, [setUser]);

  // Check again when the traveler comes back, in case they signed out in another tab.
  useEffect(() => {
    const checkIfVisible = () => {
      if (document.visibilityState === 'visible') checkSession();
    };
    checkSession();
    window.addEventListener('focus', checkIfVisible);
    window.addEventListener('online', checkIfVisible);
    return () => {
      window.removeEventListener('focus', checkIfVisible);
      window.removeEventListener('online', checkIfVisible);
    };
  }, [checkSession]);

  function retry() {
    setSession({ user: undefined, error: null });
    checkSession();
  }

  async function signOut() {
    await api.logout();
    // A full page load also clears bookings and contact details from memory.
    window.location.assign('/');
  }

  const { user, error } = session;
  const value = {
    user,
    error,
    loading: user === undefined && !error,
    retry,
    setUser,
    signOut,
    contactDraft,
    setContactDraft,
  };
  return <SessionContext value={value}>{children}</SessionContext>;
}

export const useSession = () => use(SessionContext);
