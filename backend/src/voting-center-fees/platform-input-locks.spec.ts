import { expect, test } from 'vitest';
import { PlatformInputLocks } from './platform-input-locks';

test('an in-flight survey batch holds its inputs until its TTL slot', () => {
  const locks = new PlatformInputLocks();
  expect([...locks.busy(100)]).toEqual([]);
  locks.hold(['tx#0', 'tx#1'], 400);
  expect([...locks.busy(400)]).toEqual(['tx#0', 'tx#1']);
  expect([...locks.busy(401)]).toEqual([]);
});
