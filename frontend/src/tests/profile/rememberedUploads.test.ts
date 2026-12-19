import { beforeEach, expect, test } from 'vitest';
import {
  REMEMBERED_UPLOADS_LIMIT,
  readRememberedUploads,
  rememberUpload,
  rememberedUpload,
} from '@/lib/rememberedUploads';

const key = 'profile-hosted-files:test';
beforeEach(() => localStorage.clear());

test('remembers by hash and keeps only the most recent uploads', () => {
  for (let i = 0; i <= REMEMBERED_UPLOADS_LIMIT; i++)
    rememberUpload(key, `hash${i}`, `https://ipfs.example/${i}`);
  expect(Object.keys(readRememberedUploads(key))).toHaveLength(
    REMEMBERED_UPLOADS_LIMIT,
  );
  expect(rememberedUpload(key, 'hash0')).toBeNull();
  expect(rememberedUpload(key, `hash${REMEMBERED_UPLOADS_LIMIT}`)).toBe(
    `https://ipfs.example/${REMEMBERED_UPLOADS_LIMIT}`,
  );
});

test('re-remembering a hash makes it the newest, so it survives eviction', () => {
  for (let i = 0; i < REMEMBERED_UPLOADS_LIMIT; i++)
    rememberUpload(key, `hash${i}`, `https://ipfs.example/${i}`);
  rememberUpload(key, 'hash0', 'https://ipfs.example/0');
  rememberUpload(key, 'extra', 'https://ipfs.example/extra');
  expect(rememberedUpload(key, 'hash0')).toBe('https://ipfs.example/0');
  expect(rememberedUpload(key, 'hash1')).toBeNull();
});

test('malformed or non-string entries are ignored', () => {
  localStorage.setItem(key, '{not json');
  expect(readRememberedUploads(key)).toEqual({});
  localStorage.setItem(key, JSON.stringify(['a']));
  expect(readRememberedUploads(key)).toEqual({});
  localStorage.setItem(key, JSON.stringify({ good: 'https://x', bad: 1 }));
  expect(readRememberedUploads(key)).toEqual({ good: 'https://x' });
  expect(rememberedUpload(key, 'bad')).toBeNull();
});
