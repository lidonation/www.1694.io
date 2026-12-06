import { afterEach, expect, test, vi } from 'vitest';
import {
  getManagedWalletLinks,
  getWalletLinkActions,
  withdrawWalletLink,
} from '@/services/requests/entityWalletLinks';
import {
  managedWalletLinkSchema,
  withdrawReasonSchema,
} from '@/lib/entityWalletLinks';

export const walletRow = {
  id: '00000000-0000-4000-8000-000000000001',
  stakeAddress: 'stake_test1uqexample',
  action: {
    ref: `${'a'.repeat(64)}#0`,
    id: 'gov_action1example',
    title: 'Build tools',
  },
  kind: 'key',
  state: 'linked',
  method: 'signed_message',
  provedAt: '2026-11-20T12:00:00Z',
  issuedAt: null,
  expiresAt: null,
  failure: null,
  endedAt: null,
  reason: null,
  sharedWithActions: 66,
};
const signal = () => new AbortController().signal;
afterEach(() => vi.unstubAllGlobals());
test('private reads send cookies, never cache, and parse the actual array contract', async () => {
  const fetcher = vi.fn(async () => new Response(JSON.stringify([walletRow])));
  vi.stubGlobal('fetch', fetcher);
  expect(await getManagedWalletLinks('kijani-labs', signal())).toEqual([
    walletRow,
  ]);
  expect(fetcher.mock.calls[0]).toEqual([
    expect.stringContaining('/entities/kijani-labs/wallet-links'),
    expect.objectContaining({
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      signal: expect.any(AbortSignal),
    }),
  ]);
});
test('invalid/incomplete rows and impossible action routes fail closed', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify([{ ...walletRow, provedAt: null }])),
    ),
  );
  await expect(
    getManagedWalletLinks('kijani-labs', signal()),
  ).rejects.toThrow();
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(
          JSON.stringify([
            {
              action: walletRow.action,
              stakeAddress: walletRow.stakeAddress,
              kind: 'key',
              route: 'transaction',
              rewardAccount: null,
              sharedWithActions: 0,
            },
          ]),
        ),
    ),
  );
  await expect(getWalletLinkActions('kijani-labs', signal())).rejects.toThrow();
  expect(
    managedWalletLinkSchema.safeParse({ ...walletRow, state: 'proof_pending' })
      .success,
  ).toBe(false);
});
test("reads the states of a script address's transaction proof (#520)", () => {
  expect(
    managedWalletLinkSchema.safeParse({
      ...walletRow,
      kind: 'native_script',
      method: 'transaction',
    }).success,
  ).toBe(true);
  for (const failure of [
    'not_authorised',
    'before_challenge',
    'after_expiry',
    'rolled_back',
    'metadata_differs',
    'refused_by_reviewer',
  ])
    expect(
      managedWalletLinkSchema.safeParse({
        ...walletRow,
        kind: 'native_script',
        state: 'proof_failed',
        method: null,
        provedAt: null,
        failure,
      }).success,
    ).toBe(true);
  expect(
    managedWalletLinkSchema.safeParse({
      ...walletRow,
      state: 'proof_failed',
      failure: 'guessed',
    }).success,
  ).toBe(false);
});
test('withdrawal validates reason and identity, sends only reason, and checks receipt', async () => {
  const ended = {
    ...walletRow,
    state: 'withdrawn',
    endedAt: '2026-12-05T12:00:00Z',
    reason: 'Moved funds',
  };
  const fetcher = vi.fn(async () => new Response(JSON.stringify(ended)));
  vi.stubGlobal('fetch', fetcher);
  await expect(
    withdrawWalletLink(
      'kijani-labs',
      walletRow.id,
      '  Moved funds  ',
      signal(),
    ),
  ).resolves.toEqual(ended);
  expect(fetcher.mock.calls[0]).toEqual([
    expect.stringContaining(`/${walletRow.id}/withdraw`),
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ reason: 'Moved funds' }),
    }),
  ]);
  await expect(
    withdrawWalletLink('kijani-labs', walletRow.id, ' ', signal()),
  ).rejects.toThrow();
  await expect(
    withdrawWalletLink('../other', walletRow.id, 'reason', signal()),
  ).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
  fetcher.mockImplementation(
    async () =>
      new Response(
        JSON.stringify({
          ...ended,
          id: '00000000-0000-4000-8000-000000000002',
        }),
      ),
  );
  await expect(
    withdrawWalletLink('kijani-labs', walletRow.id, 'reason', signal()),
  ).rejects.toThrow('Wrong withdrawal receipt');
});
test.each(['', ' ', '\u202e', 'x'.repeat(1001), 'a\rb'])(
  'rejects invalid withdrawal reason %j',
  (reason) =>
    expect(withdrawReasonSchema.safeParse(reason).success).toBe(false),
);
test('a server denial is not an empty list; aborts are preserved', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 404 })),
  );
  await expect(getManagedWalletLinks('kijani-labs', signal())).rejects.toThrow(
    '404',
  );
  const controller = new AbortController();
  controller.abort();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url, init) => {
      init.signal.throwIfAborted();
      return new Response('[]');
    }),
  );
  await expect(
    getManagedWalletLinks('kijani-labs', controller.signal),
  ).rejects.toThrow();
});
