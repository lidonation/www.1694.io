import { afterEach, expect, test, vi } from 'vitest';
import {
  getManagedWalletLinks,
  getTransactionCost,
  getWalletLinkActions,
  issueTransactionChallenge,
  WalletLinkRequestError,
  withdrawWalletLink,
} from '@/services/requests/entityWalletLinks';
import {
  managedWalletLinkSchema,
  metadataText,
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
  transaction: null,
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
  expect(
    managedWalletLinkSchema.safeParse({
      ...walletRow,
      action: { ...walletRow.action, ref: `${'a'.repeat(64)}#256` },
    }).success,
  ).toBe(false);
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

const ref = `${'a'.repeat(64)}#0`;
const metadata = {
  '1694': {
    entity: 'ent_7q4km2xd',
    action: ['a'.repeat(64), 0] as [string, number],
    nonce: '041608b12596a19178d9434cf1a2c4bc',
  },
};
const costAnswer = {
  action: walletRow.action,
  stakeAddress: 'stake_test17rexample',
  kind: 'native_script',
  rewardAccount: { registered: false, balance: '0' },
  feeLovelace: '181385',
  depositLovelace: '2000000',
  chargeLovelace: '0',
  confirmations: 432,
};
const challengeAnswer = {
  challengeId: '00000000-0000-4000-8000-0000000000c1',
  stakeAddress: costAnswer.stakeAddress,
  kind: 'native_script',
  metadata,
  issuedAt: '2026-12-02T18:40:00Z',
  expiresAt: '2026-12-09T18:40:00Z',
  cost: {
    feeLovelace: '181385',
    depositLovelace: '2000000',
    chargeLovelace: '0',
  },
  confirmations: 432,
};
test('the cost and the challenge are posted for the one action, and their receipts checked (#520)', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json(costAnswer))
    .mockResolvedValueOnce(Response.json(challengeAnswer, { status: 201 }));
  vi.stubGlobal('fetch', fetcher);
  expect(await getTransactionCost('kijani-labs', ref, signal())).toMatchObject({
    feeLovelace: '181385',
    depositLovelace: '2000000',
  });
  expect(
    await issueTransactionChallenge('kijani-labs', ref, signal()),
  ).toMatchObject({ metadata, expiresAt: '2026-12-09T18:40:00Z' });
  expect(
    fetcher.mock.calls.map(([url, init]) => [
      new URL(url, 'http://api.test').pathname,
      init.method,
      init.body,
      init.credentials,
    ]),
  ).toEqual([
    [
      '/entities/kijani-labs/wallet-links/transaction/cost',
      'POST',
      JSON.stringify({ action: ref }),
      'include',
    ],
    [
      '/entities/kijani-labs/wallet-links/transaction/challenge',
      'POST',
      JSON.stringify({ action: ref }),
      'include',
    ],
  ]);
});
test('a cost or challenge for another action, or with a deposit that does not fit, fails closed', async () => {
  const other = `${'b'.repeat(64)}#0`;
  for (const answer of [
    { ...costAnswer, action: { ...walletRow.action, ref: other } },
    { ...costAnswer, depositLovelace: null },
    { ...costAnswer, kind: 'key' },
    { ...costAnswer, chargeLovelace: '1' },
  ]) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(answer)),
    );
    await expect(
      getTransactionCost('kijani-labs', ref, signal()),
    ).rejects.toThrow();
  }
  for (const answer of [
    {
      ...challengeAnswer,
      metadata: {
        '1694': { ...metadata['1694'], action: ['b'.repeat(64), 0] },
      },
    },
    {
      ...challengeAnswer,
      metadata: { '1694': { ...metadata['1694'], extra: 1 } },
    },
    { ...challengeAnswer, expiresAt: challengeAnswer.issuedAt },
  ]) {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(answer)),
    );
    await expect(
      issueTransactionChallenge('kijani-labs', ref, signal()),
    ).rejects.toThrow();
  }
});
test.each([
  [503, 'method_unavailable'],
  [503, 'chain_unavailable'],
  [429, 'too_many_challenges'],
  [409, 'proof_in_progress'],
  [500, null],
] as const)(
  'a %i answer keeps its code %s for the dialog to explain',
  async (status, code) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ code: code ?? 'other' }, { status })),
    );
    const error = await getTransactionCost('kijani-labs', ref, signal()).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(WalletLinkRequestError);
    expect(error).toMatchObject({ status, code });
  },
);
test('a transaction attempt carries its metadata and the three steps; a signed message has none', () => {
  const pending = managedWalletLinkSchema.parse({
    ...walletRow,
    id: challengeAnswer.challengeId,
    kind: 'native_script',
    state: 'proof_pending',
    method: null,
    provedAt: null,
    issuedAt: challengeAnswer.issuedAt,
    expiresAt: challengeAnswer.expiresAt,
    transaction: {
      metadata,
      txHash: 'c'.repeat(64),
      blockHeight: 4200000,
      blockTime: '2026-12-03T10:00:00Z',
      depth: 120,
      confirmations: 432,
      steps: { found: true, authorised: true, deep: false },
    },
  });
  expect(pending.transaction?.steps).toEqual({
    found: true,
    authorised: true,
    deep: false,
  });
  expect(managedWalletLinkSchema.parse(walletRow).transaction).toBeNull();
  expect(metadataText(metadata)).toBe(JSON.stringify(metadata, null, 2));
  expect(JSON.parse(metadataText(metadata))).toEqual(metadata);
});
