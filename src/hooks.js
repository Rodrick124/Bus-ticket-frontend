import {
  useCallback, useEffect, useRef, useState, useSyncExternalStore,
} from 'react';
import { useSearchParams } from 'react-router';
import { isNotFound } from './api/error.ts';
import { config } from './config.ts';
import { useRealtime } from './state/realtime.tsx';
import { useSession } from './state/session.tsx';

const REFRESH_INTERVAL = 60_000;
// Live updates can come in bursts. The first is shown almost at once, and the rest together, so a
// busy trip doesn't use up the number of requests the server allows.
const LIVE_DELAY = 300;
const LIVE_GAP = 5000;
const NO_ROOMS = [];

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

/**
 * Show a long list one page at a time. The address holds the page, so it survives a reload and
 * going back. Put `listRef` on the list, with `tabIndex={-1}`: changing the page goes to its top.
 * @template T
 * @param {T[]} items
 * @param {number} size
 */
export function usePaging(items, size) {
  const [params, setParams] = useSearchParams();
  const listRef = useRef(/** @type {any} */ (null));
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const page = Math.max(1, Math.min(Math.trunc(Number(params.get('page'))) || 1, pageCount));

  /** @param {number} number */
  function setPage(number) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (number > 1) next.set('page', String(number));
      else next.delete('page');
      return next;
    }, { replace: true });
  }
  return {
    shown: items.slice((page - 1) * size, page * size),
    page,
    pageCount,
    setPage,
    listRef,
    /** @param {number} number */
    changePage(number) {
      setPage(number);
      listRef.current?.focus({ preventScroll: true });
      listRef.current?.scrollIntoView();
    },
  };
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
 *
 * With `live`, it also updates when the server says something changed. See domain/liveUpdates.ts.
 * @param {string | null | undefined} key
 * @param {() => Promise<any>} loader
 * @param {{ refresh?: boolean, live?: import('./types/realtime.ts').LiveUpdates }} [options]
 */
export function useLoad(key, loader, { refresh = false, live } = {}) {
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
  const canRefresh = (refresh || Boolean(live)) && isCurrent && result.data !== undefined;
  const updateSoon = useRef(null);

  useEffect(() => {
    if (!canRefresh) return undefined;
    let active = true;
    let busy = false;
    let again = false;
    let soonTimer;
    let lastStart = 0;

    async function update() {
      if (busy || document.visibilityState !== 'visible') return;
      busy = true;
      lastStart = Date.now();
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
        if (again) soon();
      }
    }

    function soon() {
      // What is loading now may be from before this change.
      again = busy;
      if (busy || soonTimer || !active) return;
      soonTimer = setTimeout(() => {
        soonTimer = undefined;
        update();
      }, Math.max(LIVE_DELAY, lastStart + LIVE_GAP - Date.now()));
    }
    updateSoon.current = soon;
    const stopLive = () => {
      active = false;
      clearTimeout(soonTimer);
      updateSoon.current = null;
    };
    if (!refresh) return stopLive;

    const timer = setInterval(update, REFRESH_INTERVAL);
    window.addEventListener('focus', update);
    window.addEventListener('online', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      stopLive();
      clearInterval(timer);
      window.removeEventListener('focus', update);
      window.removeEventListener('online', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [canRefresh, refresh, request, setUser]);

  let rooms = live?.rooms ?? NO_ROOMS;
  if (typeof rooms === 'function') rooms = canRefresh ? rooms(result.data) : NO_ROOMS;
  useRealtime((event) => {
    const matters = event.type === 'resync' || event.type === 'changed'
      || live?.events.includes(event.type);
    if (matters) updateSoon.current?.();
  }, rooms);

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
