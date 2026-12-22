import { openDB, type IDBPDatabase } from 'idb';

/**
 * The browser's one database for site settings. A setting is a plain value
 * under its own key: never a draft, a signature, a token or account data.
 */
const DATABASE = '1694';
const STORE = 'settings';

let connection: Promise<IDBPDatabase> | undefined;

function database() {
  connection ??= openDB(DATABASE, 1, {
    upgrade(db) {
      db.createObjectStore(STORE);
    },
    blocking(_currentVersion, _blockedVersion, event) {
      // Let another tab upgrade or clear storage instead of holding it open.
      (event.target as IDBDatabase).close();
      connection = undefined;
    },
    terminated() {
      connection = undefined;
    },
  }).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

// Each call rejects when storage is blocked; the caller decides what that means.
export async function readSetting(key: string): Promise<unknown> {
  return (await database()).get(STORE, key);
}

export async function writeSetting(key: string, value: unknown) {
  await (await database()).put(STORE, value, key);
}

export async function removeSetting(key: string) {
  await (await database()).delete(STORE, key);
}
