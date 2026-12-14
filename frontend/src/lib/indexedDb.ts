import { scopedStorageKey } from './accountDrafts';
import { IDBPDatabase, openDB } from 'idb';

let connection: Promise<IDBPDatabase> | undefined;
const table = 'metadata';
function initDB() {
  connection ??= openDB('metadata', 1, {
    upgrade(db) {
      db.createObjectStore('metadata', {
        keyPath: 'id',
        autoIncrement: true,
      });
    },
    blocking(_currentVersion, _blockedVersion, event) {
      // Release this tab's connection when another tab upgrades or clears data.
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

async function setItemToIndexedDB(key: string | null, value: any) {
  const scoped = scopedStorageKey(key);
  if (!scoped) return null;
  key = scoped;
  try {
    const db = await initDB();
    const tx = db.transaction(table, 'readwrite');
    const store = tx.objectStore(table);
    await store.put({ id: key, value });
    await tx.done;
  } catch (error) {
    console.error('Error setting item to IndexedDB:', error);
    throw error;
  }
}

async function setFileToIndexedDB(key: string, file: File) {
  try {
    const db = await initDB();

    const fileContent = await file.text();

    const fileData = {
      id: key,
      content: fileContent,
      name: file.name,
      type: file.type,
      lastModified: file.lastModified,
    };

    const tx = db.transaction(table, 'readwrite');
    const store = tx.objectStore(table);
    await store.put(fileData);
    await tx.done;
  } catch (error) {
    console.error('Error setting file to IndexedDB:', error);
    throw error;
  }
}

async function getItemFromIndexedDB(key: string | null) {
  const scoped = scopedStorageKey(key);
  if (!scoped) return null;
  key = scoped;
  const db = await initDB();
  return (await db.get(table, key))?.value;
}

async function getFileFromIndexedDB(key: string) {
  const db = await initDB();

  const tx = db.transaction(table, 'readonly');
  const store = tx.objectStore(table);
  const fileData = await store.get(key);

  if (!fileData) return null;

  return new File([fileData.content], fileData.name, {
    type: fileData.type,
    lastModified: fileData.lastModified,
  });
}

async function deleteItemFromIndexedDB(key: string | null) {
  const scoped = scopedStorageKey(key);
  if (!scoped) return null;
  key = scoped;
  const db = await initDB();
  const tx = db.transaction(table, 'readwrite');
  const store = tx.objectStore(table);
  await store.delete(key);
  await tx.done;
}

async function deleteKeysFromIndexedDB(matches: (key: IDBValidKey) => boolean) {
  const db = await initDB();
  const tx = db.transaction(table, 'readwrite');
  const store = tx.objectStore(table);
  const keys = (await store.getAllKeys()).filter(matches);
  await Promise.all(keys.map((key) => store.delete(key)));
  await tx.done;
}

async function deleteFileFromIndexedDB(key: string): Promise<void> {
  const db = await initDB();

  try {
    const tx = db.transaction(table, 'readwrite');
    const store = tx.objectStore(table);
    await store.delete(key);
    await tx.done;
    console.log(`Successfully deleted item with key: ${key}`);
  } catch (error) {
    console.error(`Failed to delete item with key: ${key}`, error);
    throw error;
  }
}

async function clearIndexedDB() {
  const db = await initDB();
  const tx = db.transaction(table, 'readwrite');
  const store = tx.objectStore(table);
  await store.clear();
  await tx.done;
}
export {
  setItemToIndexedDB,
  setFileToIndexedDB,
  getItemFromIndexedDB,
  getFileFromIndexedDB,
  deleteItemFromIndexedDB,
  deleteKeysFromIndexedDB,
  deleteFileFromIndexedDB,
  clearIndexedDB,
};
