import { writeSetting } from '@/lib/settings/database';

const AI_MODEL_PREFIX = 'voting-center-ai-model:';

/** Where a value lived in local storage before the settings database. */
function legacySetting(
  key: string,
  read: () => string,
): [string, unknown] | null {
  if (key === 'notification-role') return ['notificationRole', read()];
  if (key.startsWith(AI_MODEL_PREFIX))
    return [`aiModel:${key.slice(AI_MODEL_PREFIX.length)}`, read()];
  if (key === '1694.recent-visits') {
    try {
      return ['recentVisits', JSON.parse(read())];
    } catch {
      return ['recentVisits', []];
    }
  }
  return null;
}

/**
 * Moves settings out of local storage. Each old entry is removed only once the
 * database holds it, so a blocked database loses nothing.
 */
export function adoptLegacySettings(stored: ReadonlyMap<string, unknown>) {
  const adopted: [string, unknown][] = [];
  try {
    const storage = window.localStorage;
    // Never refreshed there, so an old copy is worth nothing.
    storage.removeItem('protocolParams');
    for (const key of Object.keys(storage)) {
      const entry = legacySetting(key, () => storage.getItem(key) ?? '');
      if (!entry) continue;
      const [name, value] = entry;
      if (stored.has(name)) {
        storage.removeItem(key);
        continue;
      }
      adopted.push(entry);
      writeSetting(name, value).then(
        () => storage.removeItem(key),
        () => {},
      );
    }
  } catch {
    // Local storage is blocked too: there is nothing to move.
  }
  return adopted;
}
