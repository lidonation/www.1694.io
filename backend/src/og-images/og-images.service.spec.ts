import type { DataSource } from 'typeorm';
import { expect, test, vi } from 'vitest';
import type { PrivateUploadStore } from '../attachment/private-upload.store';
import { DEFAULT_OG_IMAGE_TYPES } from './og-images.contract';
import { OgImagesService } from './og-images.service';
import { OG_TYPE_NAMES } from './queue';

test('save refuses types and ids the /og endpoint could never serve', async () => {
  const put = vi.fn();
  const query = vi.fn();
  const service = new OgImagesService(
    { query } as unknown as DataSource,
    { put } as unknown as PrivateUploadStore,
    ['drep'],
  );
  const png = Buffer.alloc(10);
  await expect(
    service.save('../x', 'a', 'a'.repeat(64), png),
  ).rejects.toThrow();
  await expect(
    service.save('drep', 'a/b', 'a'.repeat(64), png),
  ).rejects.toThrow();
  await expect(service.save('drep', 'a', 'nothex', png)).rejects.toThrow();
  expect(put).not.toHaveBeenCalled();
  expect(query).not.toHaveBeenCalled();
});

test('serves exactly the OG type registry names, and a type registered in a test', () => {
  const db = { query: vi.fn() } as unknown as DataSource;
  const store = {} as PrivateUploadStore;
  const registry = new OgImagesService(db, store, DEFAULT_OG_IMAGE_TYPES);
  expect(DEFAULT_OG_IMAGE_TYPES).toBe(OG_TYPE_NAMES);
  for (const name of OG_TYPE_NAMES) expect(registry.served(name)).toBe(true);
  expect(registry.served('dummy')).toBe(false);
  // A new type needs no endpoint change: it is served once it is registered.
  const withDummy = new OgImagesService(db, store, [...OG_TYPE_NAMES, 'dummy']);
  expect(withDummy.served('dummy')).toBe(true);
});
