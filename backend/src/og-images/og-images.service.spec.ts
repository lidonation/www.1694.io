import type { DataSource } from 'typeorm';
import { expect, test, vi } from 'vitest';
import type { PrivateUploadStore } from '../attachment/private-upload.store';
import { OgImagesService } from './og-images.service';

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
