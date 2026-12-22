'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  useQuery,
  type QueryKey,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { settings, type Setting } from '@/lib/settings/service';

export const SettingsContext = createContext(settings);

/** The app's settings service, for code that needs more than one value. */
export const useSettings = () => useContext(SettingsContext);

/** One setting, live: it follows every change, in this tab or another. */
export function useSetting<T>(setting: Setting<T>) {
  const service = useSettings();
  const value = useSyncExternalStore(
    service.subscribe,
    () => service.get(setting),
    () => setting.fallback,
  );
  return [value, (next: T) => service.set(setting, next)] as const;
}

/**
 * A view choice: it opens the way it was last left, and changing it here
 * leaves other views already on the page as they are.
 */
export function useRememberedView<T extends string | boolean>(
  setting: Setting<T>,
) {
  const service = useSettings();
  const ready = useSyncExternalStore(
    service.subscribe,
    service.isReady,
    () => false,
  );
  const [view, setView] = useState<T>();
  if (view === undefined && ready) setView(service.get(setting));
  return [
    view ?? setting.fallback,
    (next: T) => {
      setView(next);
      service.set(setting, next);
    },
  ] as const;
}

/**
 * For a view held in the address. An address that names no view gets the
 * remembered one; an address that does, such as a shared link, is left alone.
 * Returns what to call when the person picks a view.
 */
export function useRememberedAddressView<T extends string>(
  param: string,
  setting: Setting<T>,
) {
  const service = useSettings();
  const { key } = setting;
  useEffect(() => {
    let left = false;
    void service.load().then(() => {
      const view = service.get(setting);
      const url = new URL(window.location.href);
      if (left || view === setting.fallback || url.searchParams.has(param))
        return;
      url.searchParams.set(param, view);
      window.history.replaceState(null, '', url);
    });
    return () => {
      left = true;
    };
    // `key` identifies the setting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, param, key]);
  return (view: T) => service.set(setting, view);
}

/**
 * Something the server publishes. The copy in the settings database shows at
 * once, as placeholder data, while the current one is read in the background
 * and then kept for next time.
 */
export function useServerSetting<T extends object>(
  setting: Setting<T | null>,
  options: Omit<
    UseQueryOptions<T, Error, T, QueryKey>,
    'placeholderData' | 'select'
  >,
) {
  const service = useSettings();
  const [stored] = useSetting(setting);
  const query = useQuery({
    ...options,
    placeholderData: (() =>
      stored ?? undefined) as UseQueryOptions<T>['placeholderData'],
  });
  const { data, isPlaceholderData } = query;
  const { key } = setting;
  useEffect(() => {
    if (data && !isPlaceholderData) service.set(setting, data);
    // `key` identifies the setting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [service, key, data, isPlaceholderData]);
  return query;
}
