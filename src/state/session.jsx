import { createContext, use, useEffect, useState } from 'react';
import { api } from '../api/index.js';

const SessionContext = createContext(null);

export function SessionProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined while loading, null when signed out
  // Kept in memory only, so contact details survive going back to choose another seat.
  const [contactDraft, setContactDraft] = useState(null);

  useEffect(() => {
    api.me().then(setUser, () => setUser(null));
  }, []);

  async function signOut() {
    await api.logout();
    // A full page load also clears bookings and contact details from memory.
    window.location.assign('/');
  }

  const value = {
    user, loading: user === undefined, setUser, signOut, contactDraft, setContactDraft,
  };
  return <SessionContext value={value}>{children}</SessionContext>;
}

export const useSession = () => use(SessionContext);
