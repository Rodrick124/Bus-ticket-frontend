import { lazy, type ComponentType } from 'react';

const KEY = 'transpohub.reloadedAt';
/** A page that still can't load after a reload shows the crash message instead of looping. */
const RELOAD_AGAIN_MS = 60_000;

/** Whether reloading could help, at most once a minute. Some browsers block storage: then never. */
function mayReload() {
  if (!navigator.onLine) return false;
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY)) < RELOAD_AGAIN_MS) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

/**
 * Wraps the import of a page's file. Each release renames the files, so a tab opened before it asks
 * for one that is gone. The address has already changed by then, so a reload opens the new page.
 */
export async function loadPage<T>(load: () => Promise<T>, reload = () => window.location.reload()) {
  try {
    return await load();
  } catch (error) {
    if (!mayReload()) throw error;
    reload();
    return new Promise<T>(() => {}); // Keep what is on screen until the reload.
  }
}

/** A page that loads when it is first opened. Its frame shows the loading message. */
export const lazyPage = <Name extends string>(
  load: () => Promise<Record<Name, ComponentType<any>>>,
  name: Name,
) => lazy(async () => ({ default: (await loadPage(load))[name] }));
