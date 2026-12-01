import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { config } from './config.js';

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
 * Load data and track its state. Loading starts again when `key` changes, and late responses to
 * earlier requests are ignored. Pass a null key to skip loading.
 */
export function useLoad(key, loader) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState({ request: null });
  const request = key === null ? null : `${key}#${attempt}`;

  useEffect(() => {
    if (request === null) return undefined;
    let active = true;
    loader().then(
      (data) => { if (active) setResult({ request, data }); },
      (error) => { if (active) setResult({ request, error }); },
    );
    return () => { active = false; };
    // The request string covers everything that the loader depends on.
  }, [request]);

  const isCurrent = request !== null && result.request === request;
  return {
    loading: request !== null && !isCurrent,
    data: isCurrent ? result.data : undefined,
    error: isCurrent ? result.error : undefined,
    reload: () => setAttempt((value) => value + 1),
    setData: (data) => setResult({ request, data }),
  };
}

/** Run an action once at a time, and keep its error so the page can show it. */
export function useAction(action) {
  const [state, setState] = useState({ busy: false, error: null });

  async function run(...args) {
    if (state.busy) return;
    setState({ busy: true, error: null });
    try {
      await action(...args);
      setState({ busy: false, error: null });
    } catch (error) {
      setState({ busy: false, error });
    }
  }

  return { ...state, run, clearError: () => setState({ busy: false, error: null }) };
}
