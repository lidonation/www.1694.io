import { beforeEach, expect, test, vi } from 'vitest';
import {
  awaitingProfileOperation,
  beginProfileOperation,
  profileOperationKey,
  readProfileOperation,
  transitionProfileOperation,
  writeProfileOperation,
  withProfileSigningLock,
  reconcileProfileOperation,
} from '@/lib/profileOperation';
const scope = { stakeAddress: 'stakeA', drepId: 'drepA', network: 0 };
const hash = 'a'.repeat(64);
const anchor = { url: 'https://example.com/profile', hash: 'b'.repeat(64) };
beforeEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});
const begin = () => beginProfileOperation(scope, anchor, 123);
test('persists a scoped receipt, never signing material; other accounts and networks cannot read it', () => {
  const op = begin();
  expect(readProfileOperation(scope)).toEqual(op);
  for (const other of [
    { stakeAddress: 'stakeB' },
    { drepId: 'drepB' },
    { network: 1 },
  ])
    expect(readProfileOperation({ ...scope, ...other })).toBeNull();
  expect(Object.keys(op).sort()).toEqual(
    [
      'version',
      'id',
      'url',
      'metadataHash',
      'draftSavedAt',
      'startedAt',
      'updatedAt',
      'state',
      'stakeAddress',
      'drepId',
      'network',
    ].sort(),
  );
});
test('submitted never returns to a pre-send state, even after timeout; rejection requires evidence', () => {
  let op = transitionProfileOperation(begin(), {
    state: 'submitted',
    txHash: hash,
  });
  for (const state of ['declined', 'failed', 'blocked'] as const)
    expect(transitionProfileOperation(op, { state })).toEqual(op);
  op = transitionProfileOperation(op, { state: 'timedOut' });
  writeProfileOperation(op);
  expect(() => begin()).toThrow();
  expect(
    transitionProfileOperation(op, { state: 'rejected', verified: true }).state,
  ).toBe('rejected');
  expect(
    transitionProfileOperation(op, { state: 'expired', verified: true }).state,
  ).toBe('expired');
});
test('decline keeps no transaction identity and permits a rebuilt attempt', () => {
  const op = transitionProfileOperation(begin(), { state: 'declined' });
  writeProfileOperation(op);
  expect(op.txHash).toBeUndefined();
  expect(begin().id).not.toBe(op.id);
});
test('pending confirmation promise cannot confirm; only a true chain response then matching metadata publishes', async () => {
  writeProfileOperation(
    transitionProfileOperation(begin(), { state: 'submitted', txHash: hash }),
  );
  let resolve!: (v: boolean) => void;
  const chain = vi.fn(
    () =>
      new Promise<boolean>((r) => {
        resolve = r;
      }),
  );
  const metadata = vi.fn(async () => anchor.hash);
  const pending = reconcileProfileOperation(scope, { chain, metadata });
  expect(readProfileOperation(scope)?.state).toBe('submitted');
  expect(metadata).not.toHaveBeenCalled();
  resolve(true);
  expect((await pending)?.state).toBe('published');
});
test('old metadata stays confirmed; timeout is unknown, not failure; refreshing uses original hash', async () => {
  const op = transitionProfileOperation(begin(), {
    state: 'submitted',
    txHash: hash,
  });
  writeProfileOperation(op);
  const chain = vi.fn(async () => false);
  const metadata = vi.fn(async () => 'old');
  const result = await reconcileProfileOperation(
    scope,
    { chain, metadata },
    op.startedAt + 300001,
  );
  expect(result?.state).toBe('timedOut');
  expect(metadata).not.toHaveBeenCalled();
  chain.mockResolvedValue(true);
  expect(
    (await reconcileProfileOperation(scope, { chain, metadata }))?.state,
  ).toBe('confirmed');
  metadata.mockResolvedValue(anchor.hash);
  expect(
    (await reconcileProfileOperation(scope, { chain, metadata }))?.state,
  ).toBe('published');
  expect(chain).toHaveBeenCalledWith(hash);
});
test('errors never erase a submitted receipt; confirmed never regresses; terminal retention is 30 days', async () => {
  const op = transitionProfileOperation(begin(), {
    state: 'submitted',
    txHash: hash,
  });
  writeProfileOperation(op);
  expect(
    (
      await reconcileProfileOperation(scope, {
        chain: async () => {
          throw Error('offline');
        },
        metadata: async () => null,
      })
    )?.state,
  ).toBe('submitted');
  const confirmed = transitionProfileOperation(op, { state: 'confirmed' });
  expect(transitionProfileOperation(confirmed, { state: 'timedOut' })).toEqual(
    confirmed,
  );
  writeProfileOperation(confirmed);
  vi.spyOn(Date, 'now').mockReturnValue(op.updatedAt + 31 * 86400000);
  expect(readProfileOperation(scope)?.state).toBe('confirmed');
  writeProfileOperation(
    transitionProfileOperation(confirmed, { state: 'published' }),
  );
  vi.spyOn(Date, 'now').mockReturnValue(op.updatedAt + 62 * 86400000);
  expect(readProfileOperation(scope)).toBeNull();
  vi.restoreAllMocks();
});
test('storage failures and malformed receipts block a new transaction', () => {
  const save = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('quota');
  });
  expect(begin).toThrow();
  save.mockRestore();
  begin();
  const key = profileOperationKey(scope);
  localStorage.setItem(key, '{}');
  expect(begin).toThrow();
});

test('cross-tab signing is exclusive and missing browser locks fail closed', async () => {
  let held = false;
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: {
      request: async (
        _: string,
        __: unknown,
        action: (lock: object | null) => Promise<unknown>,
      ) => {
        if (held) return action(null);
        held = true;
        try {
          return await action({});
        } finally {
          held = false;
        }
      },
    },
  });
  let finish!: () => void;
  const send = vi.fn();
  const pending = withProfileSigningLock(scope, async () => {
    await new Promise<void>((r) => {
      finish = r;
    });
    send();
  });
  await expect(
    withProfileSigningLock(scope, async () => send()),
  ).rejects.toThrow('already open');
  finish();
  await pending;
  expect(send).toHaveBeenCalledOnce();
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: undefined,
  });
  await expect(
    withProfileSigningLock(scope, async () => send()),
  ).rejects.toThrow('requires browser locks');
  expect(send).toHaveBeenCalledOnce();
});
test('only a sent, unconfirmed or unpublished receipt is awaiting reconciliation', () => {
  const op = begin();
  expect(awaitingProfileOperation(null)).toBe(false);
  expect(awaitingProfileOperation(op)).toBe(false);
  const sent = transitionProfileOperation(op, {
    state: 'submitted',
    txHash: hash,
  });
  expect(awaitingProfileOperation(sent)).toBe(true);
  const confirmed = transitionProfileOperation(sent, { state: 'confirmed' });
  expect(awaitingProfileOperation(confirmed)).toBe(true);
  expect(
    awaitingProfileOperation(
      transitionProfileOperation(confirmed, { state: 'published' }),
    ),
  ).toBe(false);
  expect(
    awaitingProfileOperation(
      transitionProfileOperation(sent, { state: 'rejected', verified: true }),
    ),
  ).toBe(false);
});
