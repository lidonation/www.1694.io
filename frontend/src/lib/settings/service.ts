import type { z } from 'zod';
import {
  readSettings,
  removeSetting,
  writeSetting,
} from '@/lib/settings/database';
import { adoptLegacySettings } from '@/lib/settings/legacy';

/** One stored value: its key, what it reads as when unset, and its shape. */
export interface Setting<T> {
  key: string;
  fallback: T;
  schema: z.ZodType<T>;
}

type Change = { key: string; value: unknown };
const CHANNEL = '1694.settings';

/**
 * The app's settings. Everything is read from the database once, at boot, and
 * answered from memory after that. A setting reads as its fallback until then,
 * and a choice made earlier wins over the stored one. When storage is blocked,
 * choices last for the page.
 */
export function createSettingsService() {
  const values = new Map<string, unknown>();
  const parsed = new Map<string, { raw: unknown; value: unknown }>();
  const changedEarly = new Set<string>();
  const listeners = new Set<() => void>();
  let loading: Promise<void> | undefined;
  let ready = false;
  let channel: BroadcastChannel | undefined;

  const notify = () => listeners.forEach((listener) => listener());

  function apply(key: string, value: unknown) {
    if (!ready) changedEarly.add(key);
    if (value === undefined) values.delete(key);
    else values.set(key, value);
  }

  function store(key: string, value: unknown) {
    apply(key, value);
    (value === undefined ? removeSetting(key) : writeSetting(key, value)).catch(
      () => {},
    );
    channel?.postMessage({ key, value } satisfies Change);
  }

  async function read() {
    let stored = new Map<string, unknown>();
    try {
      stored = await readSettings();
    } catch {
      // Blocked storage: nothing is remembered, and nothing breaks.
    }
    for (const [key, value] of adoptLegacySettings(stored)) {
      stored.set(key, value);
    }
    for (const [key, value] of stored) {
      if (!changedEarly.has(key)) values.set(key, value);
    }
    ready = true;
    notify();
  }

  /** Settles once the stored settings are in memory. Never rejects. */
  function load() {
    if (typeof window === 'undefined') return Promise.resolve();
    loading ??= read();
    return loading;
  }

  function get<T>({ key, fallback, schema }: Setting<T>): T {
    if (!values.has(key)) return fallback;
    const raw = values.get(key);
    const known = parsed.get(key);
    // The same stored value gives the same object back, as React requires.
    if (known && known.raw === raw) return known.value as T;
    const result = schema.safeParse(raw);
    const value = result.success ? result.data : fallback;
    parsed.set(key, { raw, value });
    return value;
  }

  function set<T>(setting: Setting<T>, value: T) {
    store(setting.key, value);
    notify();
  }

  /** Changes a value that depends on the stored one, waiting for it if needed. */
  function update<T>(setting: Setting<T>, change: (current: T) => T) {
    if (ready) set(setting, change(get(setting)));
    else void load().then(() => set(setting, change(get(setting))));
  }

  function reset({ key }: Pick<Setting<unknown>, 'key'>) {
    store(key, undefined);
    notify();
  }

  /** Forgets every setting whose key starts with `prefix`. */
  async function resetAll(prefix: string) {
    await load();
    const keys = [...values.keys()].filter((key) => key.startsWith(prefix));
    keys.forEach((key) => store(key, undefined));
    if (keys.length > 0) notify();
  }

  function subscribe(listener: () => void) {
    void load();
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  /** Loads the settings and follows changes made in this browser's other tabs. */
  function start() {
    void load();
    if (typeof BroadcastChannel === 'undefined') return () => {};
    const opened = new BroadcastChannel(CHANNEL);
    channel = opened;
    opened.onmessage = ({ data }: MessageEvent<Change>) => {
      apply(data.key, data.value);
      notify();
    };
    return () => {
      opened.close();
      if (channel === opened) channel = undefined;
    };
  }

  return {
    get,
    set,
    update,
    reset,
    resetAll,
    subscribe,
    load,
    start,
    isReady: () => ready,
  };
}

export type SettingsService = ReturnType<typeof createSettingsService>;

/** The one instance. Components get it from `useSettings`. */
export const settings = createSettingsService();
