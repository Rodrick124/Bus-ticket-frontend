import {
  useCallback, useEffect, useRef, useState, useSyncExternalStore,
} from 'react';
import { isNotFound } from './api/error.js';
import { config } from './config.js';
import { useSession } from './state/session.jsx';

const REFRESH_INTERVAL = 60_000;

export function useTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} | ${config.productName}` : config.productName;
  }, [title]);
}

export function useMediaQuery(query) {
  const subscribe = useCallback((onChange) => {
    const list = window.matchMedia(query);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

function subscribeToConnection(onChange) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

export const useOnline = () =>
  useSyncExternalStore(subscribeToConnection, () => navigator.onLine);

/**
 * Load data and track its state. Loading starts again when `key` changes, and late responses to
 * earlier requests are ignored. Pass a null key to skip loading.
 *
 * With `refresh`, the data also updates quietly every minute, and when the traveler comes back to
 * the page or reconnects. If an update can't connect, the page keeps the data it already has.
 */
export function useLoad(key, loader, { refresh = false } = {}) {
  const { setUser } = useSession();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ request: null });
  const request = key === null ? null : `${key}#${attempt}`;

  const latestLoader = useRef(loader);
  useEffect(() => { latestLoader.current = loader; });

  // Goes up with every change, so a slow update can't replace newer data.
  const version = useRef(0);
  function store(next) {
    version.current += 1;
    setResult(next);
  }

  useEffect(() => {
    if (request === null) return undefined;
    let active = true;
    latestLoader.current().then(
      (data) => { if (active) store({ request, data }); },
      (error) => {
        if (!active) return;
        if (error.code === 'UNAUTHENTICATED') setUser(null);
        store({ request, error });
      },
    );
    return () => { active = false; };
  }, [request, setUser]);

  const isCurrent = request !== null && result.request === request;
  const canRefresh = refresh && isCurrent && result.data !== undefined;

  useEffect(() => {
    if (!canRefresh) return undefined;
    let active = true;
    let busy = false;

    async function update() {
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      const started = version.current;
      const isLatest = () => active && started === version.current;
      try {
        const data = await latestLoader.current();
        if (isLatest()) store({ request, data });
      } catch (error) {
        if (active && error.code === 'UNAUTHENTICATED') setUser(null);
        else if (isLatest() && isNotFound(error)) store({ request, error });
      } finally {
        busy = false;
      }
    }

    const timer = setInterval(update, REFRESH_INTERVAL);
    window.addEventListener('focus', update);
    window.addEventListener('online', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', update);
      window.removeEventListener('online', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [canRefresh, request, setUser]);

  return {
    loading: request !== null && !isCurrent,
    data: isCurrent ? result.data : undefined,
    error: isCurrent ? result.error : undefined,
    reload: () => setAttempt((value) => value + 1),
    setData: (data) => store({ request, data }),
  };
}

/** Run an action once at a time, and keep its error so the page can show it. */
export function useAction(action) {
  const { setUser } = useSession();
  const [state, setState] = useState({ busy: false, error: null });

  async function run(...args) {
    if (state.busy) return;
    setState({ busy: true, error: null });
    try {
      await action(...args);
      setState({ busy: false, error: null });
    } catch (error) {
      // The session ended, so protected pages will ask the traveler to sign in again.
      if (error.code === 'UNAUTHENTICATED') setUser(null);
      setState({ busy: false, error });
    }
  }

  return { ...state, run, clearError: () => setState({ busy: false, error: null }) };
}
