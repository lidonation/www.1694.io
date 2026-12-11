import { test, expect } from 'vitest';
import { createRowId } from '@/lib/createRowId';

test('creates distinct row ids without crypto.randomUUID (plain-HTTP pages)', () => {
  const randomUUID = globalThis.crypto.randomUUID;
  Object.defineProperty(globalThis.crypto, 'randomUUID', {
    value: undefined,
    configurable: true,
  });
  try {
    const ids = new Set(Array.from({ length: 50 }, () => createRowId()));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{32}$/);
  } finally {
    Object.defineProperty(globalThis.crypto, 'randomUUID', {
      value: randomUUID,
      configurable: true,
    });
  }
});
