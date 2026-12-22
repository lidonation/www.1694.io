import { useSyncExternalStore } from 'react';
import { readSetting, writeSetting } from './database';

/**
 * One setting kept in the settings database. It reads as `fallback` until the
 * stored value arrives, and a choice made before then wins over it.
 */
export function createSetting<T>(
  key: string,
  fallback: T,
  isValid: (value: unknown) => value is T,
) {
  let current = fallback;
  let requested = false;
  let chosen = false;
  const listeners = new Set<() => void>();
  const publish = (value: T) => {
    current = value;
    listeners.forEach((listener) => listener());
  };

  function load() {
    if (requested) return;
    requested = true;
    readSetting(key).then(
      (stored) => {
        if (!chosen && isValid(stored)) publish(stored);
      },
      // Blocked storage: the choice lasts for this page only.
      () => {},
    );
  }

  function subscribe(listener: () => void) {
    load();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function set(value: T) {
    chosen = true;
    publish(value);
    writeSetting(key, value).catch(() => {});
  }

  return {
    set,
    use: () =>
      useSyncExternalStore(
        subscribe,
        () => current,
        () => fallback,
      ),
  };
}
