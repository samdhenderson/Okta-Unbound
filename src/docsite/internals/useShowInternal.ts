/**
 * @module docsite/internals/useShowInternal
 * @description The "Show private and internal members" choice, kept in localStorage across pages.
 * @see docs/docs-site.md
 */
import { useCallback, useSyncExternalStore } from 'react';

const KEY = 'unbound-docs:show-internal';
const EVENT = 'unbound-docs:show-internal';

/** The choice when storage is refused (private mode): it lasts until the page reloads. */
let fallback = false;

const read = (): boolean => {
  try {
    const stored = window.localStorage.getItem(KEY);
    return stored === null ? fallback : stored === '1';
  } catch {
    return fallback;
  }
};

const subscribe = (notify: () => void) => {
  window.addEventListener('storage', notify);
  window.addEventListener(EVENT, notify);
  return () => {
    window.removeEventListener('storage', notify);
    window.removeEventListener(EVENT, notify);
  };
};

/** `[show, setShow]`. Off until the reader turns it on; every open page follows. */
export function useShowInternal(): [boolean, (show: boolean) => void] {
  const show = useSyncExternalStore(subscribe, read, () => false);
  const set = useCallback((next: boolean) => {
    fallback = next;
    try {
      window.localStorage.setItem(KEY, next ? '1' : '0');
    } catch {
      // Storage refused: `fallback` holds the choice.
    }
    window.dispatchEvent(new window.Event(EVENT));
  }, []);
  return [show, set];
}
