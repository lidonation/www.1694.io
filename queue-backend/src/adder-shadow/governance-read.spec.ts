import { describe, expect, it } from 'vitest';
import {
  assertReadBounds,
  isLoopbackHost,
  searchPattern,
} from './governance-read';

describe('governance read experiment guards', () => {
  const base = { slot: 300, stakeCredential: 'ab', search: '', limit: 50 };
  it('accepts bounded reads and rejects unsafe slots or limits', () => {
    expect(() => assertReadBounds(base)).not.toThrow();
    for (const bad of [
      { slot: -1 },
      { slot: 1.5 },
      { slot: Number.MAX_SAFE_INTEGER + 1 },
      { limit: 0 },
      { limit: 1001 },
      { limit: 2.5 },
    ])
      expect(() => assertReadBounds({ ...base, ...bad })).toThrow(
        'invalid read bounds',
      );
  });
  it('escapes LIKE wildcards and the escape character itself', () => {
    expect(searchPattern('')).toBe('%%');
    expect(searchPattern('50%_a\\b')).toBe('%50\\%\\_a\\\\b%');
  });
  it('allows only loopback experiment hosts', () => {
    for (const host of ['127.0.0.1', 'localhost', '[::1]'])
      expect(isLoopbackHost(host)).toBe(true);
    for (const host of ['10.0.0.1', 'db.internal', '127.0.0.2', ''])
      expect(isLoopbackHost(host)).toBe(false);
  });
});
