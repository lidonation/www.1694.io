import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { HttpException } from '@nestjs/common';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GovernanceIdentity } from '../../auth/governance-session.contract';
import type { FeeRow } from '../../voting-center-fees/fee-store';
import { VotingCenterFeesService } from '../../voting-center-fees/voting-center-fees.service';
import { RoleVoteService } from './role-vote.service';
import type { RoleVotePlanRequest } from './role-vote.contract';

const platform = C.PrivateKey.from_normal_bytes(Buffer.alloc(32, 61));
const poolKey = C.PrivateKey.from_normal_bytes(Buffer.alloc(32, 62));
const hotKey = C.PrivateKey.from_normal_bytes(Buffer.alloc(32, 63));
const stranger = C.PrivateKey.from_normal_bytes(Buffer.alloc(32, 64));
const pool: GovernanceIdentity = {
  role: 'spo',
  credential: poolKey.to_public().hash().to_bech32('pool'),
};
const committee: GovernanceIdentity = {
  role: 'committee',
  credential: hotKey.to_public().hash().to_bech32('cc_hot'),
};
const platformAddress = C.EnterpriseAddress.new(
  0,
  C.Credential.from_keyhash(platform.to_public().hash()),
)
  .to_address()
  .to_bech32();
const TIME = 1_800_000_000;
const SLOT = 1200;
const ref = (n: number) => `${n.toString(16).padStart(64, '0')}#0`;
const anchor = { url: `ipfs://${'b'.repeat(46)}`, hash: 'c'.repeat(64) };
const request = {} as Request;

const sessions = { require: vi.fn() };
const parameters = {
  min_fee_a: 44,
  min_fee_b: 155381,
  key_deposit: '2000000',
  pool_deposit: '500000000',
  coins_per_utxo_size: '4310',
  max_val_size: 5000,
  max_tx_size: 16384,
};
const chain = {
  getLatestBlock: vi.fn(),
  getEpochParameters: vi.fn(),
  getAddressUtxos: vi.fn(),
  submitTransaction: vi.fn(),
};
const rows = new Map<string, FeeRow & GovernanceIdentity>();
type HeldDraft = {
  txHash: string;
  unsignedTx: string;
  mode: FeeRow['mode'];
  walletSigners: string[];
  feeInputs: string[];
  offlineSigner: string;
  ttl: number;
};
const store = {
  quota: vi.fn().mockResolvedValue(0),
  reserved: vi.fn().mockResolvedValue(new Set<string>()),
  find: vi.fn((identity: GovernanceIdentity, hash: string) => {
    const row = rows.get(hash);
    if (
      !row ||
      row.role !== identity.role ||
      row.credential !== identity.credential
    )
      return Promise.reject(
        new HttpException({ code: 'fee_transaction_not_found' }, 404),
      );
    return Promise.resolve({ ...row });
  }),
  held: vi.fn((identity: GovernanceIdentity, slot: number) =>
    Promise.resolve(
      [...rows.entries()]
        .filter(
          ([, row]) =>
            row.credential === identity.credential &&
            row.offline_signer &&
            (row.state !== 'draft' || Number(row.expires_slot) > slot),
        )
        .map(([tx_hash, row]) => ({ ...row, tx_hash })),
    ),
  ),
  keepWitness: vi.fn(
    (identity: GovernanceIdentity, hash: string, witness: string) => {
      const row = rows.get(hash);
      if (row?.credential !== identity.credential || row.offline_witness)
        return Promise.resolve(false);
      row.offline_witness = witness;
      return Promise.resolve(true);
    },
  ),
  keepWalletWitness: vi.fn(
    (_identity: GovernanceIdentity, hash: string, witness: string) => {
      rows.get(hash).wallet_witness = witness;
      return Promise.resolve();
    },
  ),
  resumableRoleBatches: vi.fn(),
  roleBatch: vi.fn((identity: GovernanceIdentity, id: string) =>
    Promise.resolve(
      [...rows.entries()]
        .filter(
          ([, row]) =>
            row.role === identity.role &&
            row.credential === identity.credential &&
            row.role_batch_id === id,
        )
        .map(([tx_hash, row]) => ({ ...row, tx_hash })),
    ),
  ),
  beginSubmission: vi.fn(
    (
      _identity: unknown,
      hash: string,
      slot: number,
      batch?: { id: string; hashes: string[] },
    ) => {
      const row = rows.get(hash);
      if (Number(row.expires_slot) <= slot)
        return Promise.reject(
          new HttpException({ code: 'fee_transaction_expired' }, 409),
        );
      if (row.offline_signer) {
        if (!batch || row.role_batch_id !== batch.id)
          return Promise.reject(
            new HttpException({ code: 'role_vote_batch_required' }, 409),
          );
        if (batch.hashes.some((tx) => !rows.get(tx)?.offline_witness))
          return Promise.reject(
            new HttpException({ code: 'role_signature_required' }, 409),
          );
      }
      row.state = 'pending';
      return Promise.resolve('started');
    },
  ),
  advance: vi.fn((hash: string, state: FeeRow['state']) => {
    rows.get(hash).state = state;
    return Promise.resolve();
  }),
  release: vi.fn(),
  replaceHeld: vi.fn(
    (
      identity: GovernanceIdentity,
      drafts: HeldDraft[],
      _slot: number,
      platformKey?: string,
    ) => {
      for (const [hash, row] of rows)
        if (
          row.credential === identity.credential &&
          row.state === 'draft' &&
          row.offline_signer
        )
          rows.delete(hash);
      for (const draft of drafts)
        rows.set(draft.txHash, {
          ...identity,
          mode: draft.mode,
          unsigned_tx: draft.unsignedTx,
          expires_slot: String(draft.ttl),
          wallet_signers: draft.walletSigners,
          fee_inputs: draft.feeInputs,
          state: 'draft',
          platform_key: platformKey ?? null,
          offline_signer: draft.offlineSigner,
          offline_witness: null,
          role_batch_id: 'test-batch',
          role_batch_size: drafts.length,
        });
      return Promise.resolve('test-batch');
    },
  ),
};
const fees = new VotingCenterFeesService(
  sessions as never,
  { configuredNetworkId: () => 0 } as never,
  chain as never,
  store as never,
  { get: () => platform.to_bech32() } as never,
);
type Action = { type: string; expiration: number; description?: unknown };
const actions = new Map<string, Action>();
const closes = new Map<number, string>();
const gateway = {
  openActions: vi.fn<() => Promise<unknown[]>>(),
  byIds: vi.fn((refs: string[]) =>
    Promise.resolve(
      new Map(
        refs.flatMap((r) => {
          const action = actions.get(r);
          if (!action) return [];
          const [tx_hash, index] = r.split('#');
          return [
            [
              r,
              {
                tx_hash,
                cert_index: Number(index),
                governance_type: action.type,
                expiration: action.expiration,
                ratified_epoch: null,
                enacted_epoch: null,
                dropped_epoch: null,
                expired_epoch: null,
                submitted_at: null,
              },
            ],
          ];
        }),
      ),
    ),
  ),
  description: vi.fn((action: { tx_hash: string; cert_index: number }) =>
    Promise.resolve(
      actions.get(`${action.tx_hash}#${action.cert_index}`)?.description ??
        null,
    ),
  ),
  epochBounds: vi.fn((epochs: number[]) =>
    Promise.resolve(
      new Map(
        epochs.flatMap((e) =>
          closes.has(e) ? [[e, { start: '', end: closes.get(e) }]] : [],
        ),
      ),
    ),
  ),
};
const survey = {
  txHash: 'ab'.repeat(32),
  index: 4,
  source: 'platform' as const,
  question: 1,
  options: { yes: 2, no: 1, abstain: 0 },
};
const roleAssignments = vi.fn<
  () => Promise<
    Map<
      string,
      {
        spo?: typeof survey;
        committee?: Omit<typeof survey, 'source'> & { source: 'linked' };
      }
    >
  >
>();
const sentiment = { vote: vi.fn(), read: vi.fn() };
const poolDetails = { getPool: vi.fn(), getPoolMetadata: vi.fn() };
const service = new RoleVoteService(
  sessions as never,
  { currentEpoch: () => Promise.resolve(500), roleAssignments } as never,
  gateway as never,
  fees,
  sentiment as never,
  poolDetails as never,
);
const plan = (
  identity: GovernanceIdentity,
  votes: RoleVotePlanRequest['votes'],
): RoleVotePlanRequest => ({
  credential: identity.credential,
  fee: { mode: 'sponsored' },
  votes,
});
const utxo = (n: number) => ({
  address: platformAddress,
  tx_hash: n.toString(16).padStart(64, 'e'),
  output_index: 0,
  amount: [{ unit: 'lovelace', quantity: '5000000' }],
});
const signerOutput = (key: C.PrivateKey, txHash: string) => ({
  method: 'cardano-signer' as const,
  signature: key.sign(Buffer.from(txHash, 'hex')).to_hex(),
  publicKey: Buffer.from(key.to_public().as_bytes()).toString('hex'),
});
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();

async function buildAll(
  identity: GovernanceIdentity,
  votes: RoleVotePlanRequest['votes'],
) {
  const { groups } = await service.plan(request, plan(identity, votes));
  return service.build(request, {
    ...plan(identity, votes),
    votes: groups.flatMap((group) =>
      group.votes.map(({ surveyStatus: _status, ...vote }) => vote),
    ),
    groups: groups.map((g) => g.votes.map(({ action }) => action)),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  roleAssignments.mockResolvedValue(new Map());
  rows.clear();
  actions.clear();
  closes.clear();
  sessions.require.mockResolvedValue(pool);
  chain.getLatestBlock.mockResolvedValue({ slot: SLOT, time: TIME });
  chain.getEpochParameters.mockResolvedValue(parameters);
  chain.getAddressUtxos.mockResolvedValue([utxo(1), utxo(2), utxo(3)]);
  chain.submitTransaction.mockImplementation((cbor: string) =>
    Promise.resolve(
      C.FixedTransaction.from_hex(cbor).transaction_hash().to_hex(),
    ),
  );
  actions.set(ref(1), { type: 'info_action', expiration: 500 });
  actions.set(ref(2), { type: 'hard_fork_initiation', expiration: 501 });
  closes.set(500, iso(TIME + 3600));
  closes.set(501, iso(TIME + 10 * 86400));
});

it('names each action to vote on and what it asks for, and leaves out only what cannot be read', async () => {
  actions.set(ref(4), { type: 'treasury_withdrawals', expiration: 501 });
  gateway.openActions.mockResolvedValue([
    ...(await gateway.byIds([ref(1), ref(4)])).values(),
  ]);
  const anchor = vi.fn(() =>
    Promise.resolve({
      state: 'match',
      document: { body: { title: 'Fund Mithril' } },
    }),
  );
  const withdrawals = vi
    .fn()
    .mockResolvedValueOnce([
      { address: 'a', amountLovelace: '1917224000000', isScript: true },
      { address: 'b', amountLovelace: '1000000', isScript: true },
    ])
    .mockRejectedValue(new Error('budget_exhausted'));
  Object.assign(gateway, { anchor, withdrawals });
  sessions.require.mockResolvedValue({
    role: 'drep',
    credential: C.DRep.new_key_hash(poolKey.to_public().hash()).to_bech32(true),
  });

  expect((await service.queue(request)).actions).toEqual([
    expect.objectContaining({
      action: ref(1),
      title: 'Fund Mithril',
      withdrawalTotalLovelace: null,
    }),
    expect.objectContaining({
      action: ref(4),
      title: 'Fund Mithril',
      closesAt: iso(TIME + 10 * 86400).replace('.000Z', 'Z'),
      withdrawalTotalLovelace: '1917225000000',
    }),
  ]);
  expect((await service.queue(request)).actions[1]).toMatchObject({
    title: 'Fund Mithril',
    withdrawalTotalLovelace: null,
  });
});

it('filters each queue and refuses an action the current role cannot vote on', async () => {
  actions.set(ref(3), { type: 'no_confidence', expiration: 500 });
  actions.set(ref(4), { type: 'treasury_withdrawals', expiration: 501 });
  gateway.openActions.mockResolvedValue([
    ...(await gateway.byIds([...actions.keys()])).values(),
  ]);
  const poolQueue = await service.queue(request);
  expect(poolQueue.actions.map((item) => item.action)).toContain(ref(3));
  expect(poolQueue.actions.map((item) => item.action)).not.toContain(ref(4));
  sessions.require.mockResolvedValue(committee);
  const committeeQueue = await service.queue(request);
  expect(committeeQueue.actions.map((item) => item.action)).toContain(ref(4));
  await expect(service.eligibility(request, ref(3))).resolves.toEqual({
    eligible: false,
  });
});

it('builds a kept DRep transaction for the same offline signing page', async () => {
  const drep = {
    role: 'drep' as const,
    credential: C.DRep.new_key_hash(poolKey.to_public().hash()).to_bech32(true),
  };
  sessions.require.mockResolvedValue(drep);
  const {
    transactions: [tx],
  } = await buildAll(drep, [
    { action: ref(1), choice: 'yes', rationale: null },
  ]);
  expect(tx.commands.sign).toContain('--secret-key drep.skey');
  await expect(
    service.sign(request, tx.txHash, {
      credential: drep.credential,
      ...signerOutput(poolKey, tx.txHash),
    }),
  ).resolves.toMatchObject({ state: 'ready' });
  expect(chain.submitTransaction).not.toHaveBeenCalled();
});

describe('DRep profile update', () => {
  const drep = {
    role: 'drep' as const,
    credential: C.DRep.new_key_hash(poolKey.to_public().hash()).to_bech32(true),
  };
  const update = {
    credential: drep.credential,
    fee: { mode: 'sponsored' as const },
    anchor,
  };

  it('keeps an update for the session key that Cardano Signer can sign', async () => {
    sessions.require.mockResolvedValue(drep);
    const {
      batchId,
      transactions: [tx],
    } = await service.drepUpdate(request, update);
    const body = C.FixedTransaction.from_hex(tx.file.envelope.cborHex).body();
    const cert = body.certs()?.get(0).as_drep_update();
    expect(body.certs()?.len()).toBe(1);
    expect(cert?.voting_credential().to_keyhash()?.to_hex()).toBe(
      poolKey.to_public().hash().to_hex(),
    );
    expect(cert?.anchor()?.url().url()).toBe(anchor.url);
    expect(cert?.anchor()?.anchor_data_hash().to_hex()).toBe(anchor.hash);
    expect(body.voting_procedures()).toBeUndefined();
    expect(tx.votes).toEqual([]);
    expect(tx.commands.sign).toBe(
      `cardano-signer sign --data-hex ${tx.txHash} --secret-key drep.skey --json`,
    );
    await expect(
      service.sign(request, tx.txHash, {
        credential: drep.credential,
        ...signerOutput(poolKey, tx.txHash),
      }),
    ).resolves.toMatchObject({ state: 'ready' });
    await expect(
      service.sign(request, tx.txHash, {
        credential: drep.credential,
        ...signerOutput(stranger, tx.txHash),
      }),
    ).rejects.toMatchObject({ response: { code: 'signed_with_another_key' } });
    expect(chain.submitTransaction).not.toHaveBeenCalled();
    await service.sendBatch(request, batchId);
    expect(chain.submitTransaction).toHaveBeenCalledTimes(1);
  });

  it('refuses another key or another role', async () => {
    sessions.require.mockResolvedValue(drep);
    await expect(
      service.sign(request, 'f'.repeat(64), {
        credential: drep.credential,
        ...signerOutput(poolKey, 'f'.repeat(64)),
      }),
    ).rejects.toBeInstanceOf(HttpException);
    await expect(
      service.drepUpdate(request, { ...update, credential: pool.credential }),
    ).rejects.toMatchObject({
      response: { code: 'invalid_governance_signer' },
    });
    sessions.require.mockResolvedValue(pool);
    await expect(
      service.drepUpdate(request, { ...update, credential: pool.credential }),
    ).rejects.toMatchObject({ response: { code: 'wrong_governance_role' } });
  });
});

describe('planning and building', () => {
  it('keeps a pool vote with the pool as voter, the platform paying, and no wallet signature to collect', async () => {
    const { transactions } = await buildAll(pool, [
      { action: ref(2), choice: 'yes', rationale: anchor },
    ]);
    expect(transactions).toHaveLength(1);
    const [kept] = transactions;
    const tx = C.FixedTransaction.from_hex(kept.file.envelope.cborHex);
    const voter = tx.body().voting_procedures().get_voters().get(0);
    expect(voter.to_stake_pool_key_hash()?.to_hex()).toBe(
      poolKey.to_public().hash().to_hex(),
    );
    expect(kept).toMatchObject({
      txHash: tx.transaction_hash().to_hex(),
      state: 'awaiting_signature',
      votes: [{ action: ref(2), choice: 'yes', rationale: anchor }],
      expiresSlot: SLOT + 48 * 3600,
      expiresAt: iso(TIME + 48 * 3600),
    });
    expect(rows.get(kept.txHash)).toMatchObject({
      wallet_signers: [],
      offline_signer: poolKey.to_public().hash().to_hex(),
    });
    expect(kept.commands).toEqual({
      sign: `cardano-signer sign --data-hex ${kept.txHash} --secret-key cold.skey --json`,
      txid: `cardano-cli conway transaction txid --tx-file ${kept.file.name}`,
      witness: `cardano-cli conway transaction witness --tx-body-file ${kept.file.name} --signing-key-file cold.skey --out-file ${kept.file.name.replace('.json', '.witness')}`,
    });
  });

  it('never lets validity pass the earliest close among its actions', async () => {
    const { transactions } = await buildAll(pool, [
      { action: ref(2), choice: 'no', rationale: null },
      { action: ref(1), choice: 'yes', rationale: null },
    ]);
    expect(transactions).toHaveLength(1);
    expect(transactions[0].expiresSlot).toBe(SLOT + 3600);
    expect(transactions[0].votes.map(({ action }) => action).sort()).toEqual(
      [ref(1), ref(2)].sort(),
    );
  });

  it('splits a ballot over the size limit into transactions on separate platform inputs', async () => {
    chain.getEpochParameters.mockResolvedValue({
      ...parameters,
      max_tx_size: 850,
    });
    for (let n = 3; n <= 6; n++)
      actions.set(ref(n), { type: 'info_action', expiration: 501 });
    const votes = [3, 4, 5, 6].map((n) => ({
      action: ref(n),
      choice: 'abstain' as const,
      rationale: anchor,
    }));
    const { transactions } = await buildAll(pool, votes);
    expect(transactions.length).toBeGreaterThan(1);
    const inputs = transactions.map(
      ({ txHash }) => rows.get(txHash).fee_inputs,
    );
    expect(new Set(inputs.flat()).size).toBe(inputs.flat().length);
    expect(
      transactions
        .flatMap((t) => t.votes)
        .map((v) => v.action)
        .sort(),
    ).toEqual(votes.map((v) => v.action).sort());
  });

  it('keeps nothing when the platform cannot fund every transaction of the plan', async () => {
    chain.getEpochParameters.mockResolvedValue({
      ...parameters,
      max_tx_size: 700,
    });
    chain.getAddressUtxos.mockResolvedValue([utxo(1), utxo(2)]);
    for (let n = 3; n <= 5; n++)
      actions.set(ref(n), { type: 'info_action', expiration: 501 });
    await expect(
      buildAll(
        pool,
        [3, 4, 5].map((n) => ({
          action: ref(n),
          choice: 'yes' as const,
          rationale: anchor,
        })),
      ),
    ).rejects.toMatchObject({ response: { code: 'sponsorship_unavailable' } });
    expect(rows.size).toBe(0);
  });

  it('refuses at review a self-pay split the wallet cannot fund from separate inputs', async () => {
    chain.getEpochParameters.mockResolvedValue({
      ...parameters,
      max_tx_size: 700,
    });
    const wallet = C.PrivateKey.from_normal_bytes(Buffer.alloc(32, 66));
    const walletAddress = C.EnterpriseAddress.new(
      0,
      C.Credential.from_keyhash(wallet.to_public().hash()),
    ).to_address();
    const walletUtxo = C.TransactionUnspentOutput.new(
      C.TransactionInput.new(C.TransactionHash.from_hex('dd'.repeat(32)), 2),
      C.TransactionOutput.new(
        walletAddress,
        C.Value.new(C.BigNum.from_str('9000000')),
      ),
    );
    for (let n = 3; n <= 5; n++)
      actions.set(ref(n), { type: 'info_action', expiration: 501 });
    await expect(
      service.plan(request, {
        ...plan(
          pool,
          [3, 4, 5].map((n) => ({
            action: ref(n),
            choice: 'yes' as const,
            rationale: anchor,
          })),
        ),
        fee: {
          mode: 'self-pay',
          wallet: {
            changeAddress: walletAddress.to_bech32(),
            utxos: [walletUtxo.to_hex()],
          },
        },
      }),
    ).rejects.toMatchObject({
      response: { code: 'wallet_funding_insufficient' },
    });
    expect(rows.size).toBe(0);
  });

  it('refuses to build for an action whose epoch has already ended at the tip', async () => {
    closes.set(500, iso(TIME));
    const votes = [{ action: ref(1), choice: 'yes' as const, rationale: null }];
    await expect(buildAll(pool, votes)).rejects.toMatchObject({ status: 404 });
    expect(rows.size).toBe(0);
  });

  it('replaces the earlier unsent plan and never holds more transactions than the sponsored quota left', async () => {
    const first = await buildAll(pool, [
      { action: ref(1), choice: 'yes', rationale: null },
    ]);
    const second = await buildAll(pool, [
      { action: ref(2), choice: 'no', rationale: null },
    ]);
    expect([...rows.keys()]).toEqual([second.transactions[0].txHash]);
    expect(rows.has(first.transactions[0].txHash)).toBe(false);
    chain.getEpochParameters.mockResolvedValue({
      ...parameters,
      max_tx_size: 700,
    });
    store.quota.mockResolvedValueOnce(9).mockResolvedValueOnce(9);
    for (let n = 3; n <= 4; n++)
      actions.set(ref(n), { type: 'info_action', expiration: 501 });
    await expect(
      service.plan(
        request,
        plan(
          pool,
          [3, 4].map((n) => ({
            action: ref(n),
            choice: 'yes' as const,
            rationale: anchor,
          })),
        ),
      ),
    ).rejects.toMatchObject({
      response: { code: 'sponsorship_limit_reached' },
    });
  });

  it('refuses a build whose split is not the reviewed plan', async () => {
    const votes = [{ action: ref(1), choice: 'yes' as const, rationale: null }];
    await expect(
      service.build(request, { ...plan(pool, votes), groups: [[ref(2)]] }),
    ).rejects.toMatchObject({ response: { code: 'role_vote_plan_changed' } });
    expect(rows.size).toBe(0);
  });

  it('keeps the earlier plan when a new build is refused', async () => {
    const first = await buildAll(pool, [
      { action: ref(1), choice: 'yes', rationale: null },
    ]);
    const votes = [{ action: ref(2), choice: 'no' as const, rationale: null }];
    await expect(
      service.build(request, { ...plan(pool, votes), groups: [[ref(1)]] }),
    ).rejects.toMatchObject({ response: { code: 'role_vote_plan_changed' } });
    const { groups } = await service.plan(request, plan(pool, votes));
    chain.getAddressUtxos.mockResolvedValue([]);
    await expect(
      service.build(request, {
        ...plan(pool, votes),
        groups: groups.map((g) => g.votes.map(({ action }) => action)),
      }),
    ).rejects.toMatchObject({ response: { code: 'sponsorship_unavailable' } });
    expect([...rows.keys()]).toEqual([first.transactions[0].txHash]);
    expect(store.reserved).toHaveBeenLastCalledWith(
      expect.any(Array),
      SLOT,
      pool,
    );
  });

  it.each([
    ['a pool', 'treasury_withdrawals', undefined],
    ['a pool', 'new_constitution', undefined],
    [
      'a pool',
      'parameter_change',
      {
        tag: 'ParameterChange',
        contents: [null, { committeeMinSize: 7 }, null],
      },
    ],
    ['a committee member', 'no_confidence', undefined],
    ['a committee member', 'new_committee', undefined],
  ])('refuses %s a vote on %s', async (who, type, description) => {
    sessions.require.mockResolvedValue(who === 'a pool' ? pool : committee);
    actions.set(ref(9), { type, expiration: 501, description });
    await expect(
      service.plan(
        request,
        plan(who === 'a pool' ? pool : committee, [
          { action: ref(9), choice: 'yes', rationale: null },
        ]),
      ),
    ).rejects.toMatchObject({
      response: { code: 'role_cannot_vote_on_action' },
    });
  });

  it('lets a pool vote on a security-group parameter change and a committee member on a treasury withdrawal', async () => {
    actions.set(ref(7), {
      type: 'parameter_change',
      expiration: 501,
      description: {
        tag: 'ParameterChange',
        contents: [null, { maxTxSize: 16384 }, null],
      },
    });
    actions.set(ref(8), { type: 'treasury_withdrawals', expiration: 501 });
    await expect(
      service.plan(
        request,
        plan(pool, [{ action: ref(7), choice: 'no', rationale: null }]),
      ),
    ).resolves.toMatchObject({ groups: [{ votes: [{ action: ref(7) }] }] });
    sessions.require.mockResolvedValue(committee);
    const { transactions } = await buildAll(committee, [
      { action: ref(8), choice: 'yes', rationale: null },
    ]);
    const voter = C.FixedTransaction.from_hex(
      transactions[0].file.envelope.cborHex,
    )
      .body()
      .voting_procedures()
      .get_voters()
      .get(0);
    expect(
      voter
        .to_constitutional_committee_hot_credential()
        ?.to_keyhash()
        ?.to_hex(),
    ).toBe(hotKey.to_public().hash().to_hex());
    expect(transactions[0].commands.sign).toContain('--secret-key cc-hot.skey');
  });

  it('refuses a closed action, another credential and a delegator session', async () => {
    actions.set(ref(9), { type: 'info_action', expiration: 499 });
    await expect(
      service.plan(
        request,
        plan(pool, [{ action: ref(9), choice: 'yes', rationale: null }]),
      ),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      service.plan(request, {
        ...plan(pool, [{ action: ref(1), choice: 'yes', rationale: null }]),
        credential: committee.credential,
      }),
    ).rejects.toMatchObject({
      response: { code: 'invalid_governance_signer' },
    });
    sessions.require.mockResolvedValue({
      role: 'delegator',
      credential: 'stake-test',
    });
    await expect(service.list(request)).rejects.toMatchObject({
      response: { code: 'wrong_governance_role' },
    });
  });
});

describe('signing and sending', () => {
  async function keptVote() {
    const { transactions } = await buildAll(pool, [
      { action: ref(2), choice: 'yes', rationale: null },
    ]);
    return transactions[0];
  }

  it('stores a verified Cardano Signer signature, assembles the witnesses and sends', async () => {
    const kept = await keptVote();
    const result = await service.sign(request, kept.txHash, {
      credential: pool.credential,
      ...signerOutput(poolKey, kept.txHash),
    });
    expect(result.state).toBe('ready');
    expect(chain.submitTransaction).not.toHaveBeenCalled();
    await expect(fees.send(pool, kept.txHash)).rejects.toMatchObject({
      response: { code: 'role_vote_batch_required' },
    });
    await expect(
      service.sendBatch(request, 'test-batch'),
    ).resolves.toMatchObject({ transactions: [{ state: 'submitted' }] });
    expect(chain.submitTransaction).toHaveBeenCalledTimes(1);
    const sent = C.FixedTransaction.from_hex(
      chain.submitTransaction.mock.calls[0][0] as string,
    );
    expect(sent.transaction_hash().to_hex()).toBe(kept.txHash);
    const vkeys = sent.witness_set().vkeys();
    const signers = Array.from({ length: vkeys.len() }, (_, i) => {
      const w = vkeys.get(i);
      expect(
        w
          .vkey()
          .public_key()
          .verify(Buffer.from(kept.txHash, 'hex'), w.signature()),
      ).toBe(true);
      return w.vkey().public_key().hash().to_hex();
    }).sort();
    expect(signers).toEqual(
      [platform, poolKey].map((k) => k.to_public().hash().to_hex()).sort(),
    );
  });

  it('accepts a cardano-cli witness file the same way', async () => {
    const kept = await keptVote();
    const witness = C.Vkeywitness.new(
      C.Vkey.new(poolKey.to_public()),
      poolKey.sign(Buffer.from(kept.txHash, 'hex')),
    );
    const file = JSON.stringify({
      type: 'TxWitness ConwayEra',
      description: 'Key Witness ShelleyEra',
      cborHex: witness.to_hex(),
    });
    await expect(
      service.sign(request, kept.txHash, {
        credential: pool.credential,
        method: 'cardano-cli',
        witness: file,
      }),
    ).resolves.toMatchObject({ state: 'ready' });
    expect(chain.submitTransaction).not.toHaveBeenCalled();
  });

  it('refuses another key or another hash, keeps nothing and sends nothing', async () => {
    const kept = await keptVote();
    await expect(
      service.sign(request, kept.txHash, {
        credential: pool.credential,
        ...signerOutput(stranger, kept.txHash),
      }),
    ).rejects.toMatchObject({ response: { code: 'signed_with_another_key' } });
    await expect(
      service.sign(request, kept.txHash, {
        credential: pool.credential,
        ...signerOutput(poolKey, 'ab'.repeat(32)),
      }),
    ).rejects.toMatchObject({ response: { code: 'signature_refused' } });
    expect(rows.get(kept.txHash)?.offline_witness).toBeNull();
    expect(chain.submitTransaction).not.toHaveBeenCalled();
  });

  it('refuses to sign or send an expired transaction', async () => {
    const kept = await keptVote();
    chain.getLatestBlock.mockResolvedValue({
      slot: kept.expiresSlot,
      time: TIME + (kept.expiresSlot - SLOT),
    });
    await expect(
      service.sign(request, kept.txHash, {
        credential: pool.credential,
        ...signerOutput(poolKey, kept.txHash),
      }),
    ).rejects.toMatchObject({ response: { code: 'role_vote_expired' } });
    rows.get(kept.txHash).offline_witness = C.Vkeywitness.new(
      C.Vkey.new(poolKey.to_public()),
      poolKey.sign(Buffer.from(kept.txHash, 'hex')),
    ).to_hex();
    await expect(
      service.sendBatch(request, rows.get(kept.txHash).role_batch_id),
    ).rejects.toMatchObject({
      response: { code: 'fee_transaction_expired' },
    });
    await expect(service.read(request, kept.txHash)).resolves.toMatchObject({
      state: 'expired',
    });
    expect(chain.submitTransaction).not.toHaveBeenCalled();
  });

  it.each([
    [pool, poolKey, false],
    [
      {
        role: 'drep',
        credential: C.DRep.new_key_hash(poolKey.to_public().hash()).to_bech32(
          true,
        ),
      },
      poolKey,
      true,
    ],
    [committee, hotKey, false],
  ] as const)(
    'requires two matching witnesses for %o before sending',
    async (identity, roleKey, offline) => {
      sessions.require.mockResolvedValue(identity);
      const wallet = C.PrivateKey.from_normal_bytes(Buffer.alloc(32, 65));
      const walletAddress = C.EnterpriseAddress.new(
        0,
        C.Credential.from_keyhash(wallet.to_public().hash()),
      ).to_address();
      const walletUtxo = C.TransactionUnspentOutput.new(
        C.TransactionInput.new(C.TransactionHash.from_hex('dd'.repeat(32)), 1),
        C.TransactionOutput.new(
          walletAddress,
          C.Value.new(C.BigNum.from_str('9000000')),
        ),
      );
      chain.getAddressUtxos.mockImplementation((address: string) =>
        Promise.resolve(
          address === walletAddress.to_bech32()
            ? [
                {
                  address,
                  tx_hash: 'dd'.repeat(32),
                  output_index: 1,
                  amount: [{ unit: 'lovelace', quantity: '9000000' }],
                },
              ]
            : [],
        ),
      );
      const votes = [
        { action: ref(2), choice: 'yes' as const, rationale: null },
      ];
      const selfPay = {
        ...plan(identity, votes),
        fee: {
          mode: 'self-pay' as const,
          ...(offline
            ? { offlineAddress: walletAddress.to_bech32() }
            : {
                wallet: {
                  changeAddress: walletAddress.to_bech32(),
                  utxos: [walletUtxo.to_hex()],
                },
              }),
        },
      };
      const { groups } = await service.plan(request, selfPay);
      expect(groups).toHaveLength(1);
      const [group] = groups;
      expect(group.voteBytes).toHaveLength(votes.length);
      expect(group.voteBytes.every((bytes) => bytes > 0)).toBe(true);
      expect(group.overheadBytes).toBeGreaterThanOrEqual(0);
      expect(group.overheadBytes + group.voteBytes[0]).toBe(group.size);
      const {
        batchId,
        transactions: [kept],
      } = await service.build(request, {
        ...selfPay,
        groups: groups.map((g) => g.votes.map(({ action }) => action)),
      });
      const body = C.FixedTransaction.from_hex(
        kept.file.envelope.cborHex,
      ).body();
      expect(body.inputs().len()).toBe(1);
      expect(body.inputs().get(0).to_hex()).toBe(walletUtxo.input().to_hex());
      expect(body.outputs().get(0).address().to_hex()).toBe(
        walletAddress.to_hex(),
      );
      expect(body.required_signers()?.contains(wallet.to_public().hash())).toBe(
        true,
      );
      expect(rows.get(kept.txHash)?.wallet_signers).toEqual([
        wallet.to_public().hash().to_hex(),
      ]);
      await expect(
        service.sign(request, kept.txHash, {
          credential: identity.credential,
          ...signerOutput(roleKey, kept.txHash),
        }),
      ).resolves.toMatchObject({ state: 'awaiting_wallet' });
      expect(chain.submitTransaction).not.toHaveBeenCalled();
      await expect(service.sendBatch(request, batchId)).rejects.toMatchObject({
        response: { code: 'invalid_wallet_witness' },
      });
      if (offline) {
        for (const [key, hash, code] of [
          [roleKey, kept.txHash, 'signed_with_another_key'],
          [wallet, '12'.repeat(32), 'signature_refused'],
        ] as const) {
          await expect(
            service.sign(request, kept.txHash, {
              credential: identity.credential,
              ...signerOutput(key, hash),
              method: 'payment-cardano-signer',
            }),
          ).rejects.toMatchObject({ response: { code } });
        }
      }
      const walletWitnesses = C.TransactionWitnessSet.new();
      const vkeys = C.Vkeywitnesses.new();
      vkeys.add(
        C.Vkeywitness.new(
          C.Vkey.new(wallet.to_public()),
          wallet.sign(Buffer.from(kept.txHash, 'hex')),
        ),
      );
      walletWitnesses.set_vkeys(vkeys);
      await expect(
        service.sign(request, kept.txHash, {
          credential: identity.credential,
          ...(offline
            ? {
                ...signerOutput(wallet, kept.txHash),
                method: 'payment-cardano-signer' as const,
              }
            : {
                method: 'payment-wallet' as const,
                witness: walletWitnesses.to_hex(),
              }),
        }),
      ).resolves.toMatchObject({ state: 'ready' });
      expect(chain.submitTransaction).not.toHaveBeenCalled();
      await expect(
        fees.send(identity, kept.txHash, walletWitnesses.to_hex()),
      ).rejects.toMatchObject({
        response: { code: 'role_vote_batch_required' },
      });
      await expect(service.sendBatch(request, batchId)).resolves.toMatchObject({
        transactions: [{ state: 'submitted' }],
      });
      const sent = C.FixedTransaction.from_hex(
        chain.submitTransaction.mock.calls[0][0] as string,
      );
      expect(sent.witness_set().vkeys()?.len()).toBe(2);
    },
  );

  it('rejects payment bytes encoded with a stake prefix before lookup', async () => {
    const address = C.EnterpriseAddress.new(
      0,
      C.Credential.from_keyhash(poolKey.to_public().hash()),
    ).to_address();
    await expect(
      fees.offlineVoteFunding(address.to_bech32('stake_test')),
    ).rejects.toMatchObject({ response: { code: 'invalid_payment_address' } });
    expect(chain.getAddressUtxos).not.toHaveBeenCalled();
  });

  it('refuses a wrong-network offline address before querying its inputs', async () => {
    const wrongNetwork = C.EnterpriseAddress.new(
      1,
      C.Credential.from_keyhash(poolKey.to_public().hash()),
    ).to_address();
    const input = plan(pool, [
      { action: ref(2), choice: 'yes', rationale: null },
    ]);
    await expect(
      service.plan(request, {
        ...input,
        fee: { mode: 'self-pay', offlineAddress: wrongNetwork.to_bech32() },
      }),
    ).rejects.toMatchObject({ response: { code: 'invalid_payment_address' } });
    expect(chain.getAddressUtxos).not.toHaveBeenCalled();
  });

  it('never sends a kept vote without its offline signature', async () => {
    const kept = await keptVote();
    await expect(fees.send(pool, kept.txHash)).rejects.toMatchObject({
      response: { code: 'role_signature_required' },
    });
  });

  it('lists recovery summaries for the session identity and refuses a delegator before storage', async () => {
    const batches = [{ batchId: 'batch-fixture', transactionCount: 2 }];
    store.resumableRoleBatches.mockClear().mockResolvedValue(batches);
    await expect(service.resumableBatches(request)).resolves.toEqual({
      batches,
    });
    expect(store.resumableRoleBatches).toHaveBeenCalledWith(pool, SLOT);
    sessions.require.mockResolvedValue({ ...pool, role: 'delegator' });
    await expect(service.resumableBatches(request)).rejects.toMatchObject({
      status: 403,
    });
    expect(store.resumableRoleBatches).toHaveBeenCalledTimes(1);
  });

  it('refuses batch discovery for a valid DRep session before querying the tip or storage', async () => {
    sessions.require.mockResolvedValue({
      role: 'drep',
      credential: C.DRep.new_key_hash(poolKey.to_public().hash()).to_bech32(
        true,
      ),
    });
    await expect(service.resumableBatches(request)).rejects.toMatchObject({
      status: 403,
      response: { code: 'wrong_governance_role' },
    });
    expect(chain.getLatestBlock).not.toHaveBeenCalled();
    expect(store.resumableRoleBatches).not.toHaveBeenCalled();
  });

  it('shows a credential only its own kept transactions', async () => {
    const kept = await keptVote();
    await expect(service.list(request)).resolves.toMatchObject({
      transactions: [{ txHash: kept.txHash, state: 'awaiting_signature' }],
    });
    sessions.require.mockResolvedValue({
      role: 'spo',
      credential: stranger.to_public().hash().to_bech32('pool'),
    });
    await expect(service.list(request)).resolves.toEqual({ transactions: [] });
    await expect(service.read(request, kept.txHash)).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe('role survey answers', () => {
  const label = C.BigNum.from_str('17');
  const vote = {
    action: ref(1),
    choice: 'yes' as const,
    rationale: { url: `ipfs://${'b'.repeat(59)}`, hash: 'cd'.repeat(32) },
  };
  it('carries one SPO answer with the chosen option, the same rationale and explicit cold key proof', async () => {
    roleAssignments.mockResolvedValue(new Map([[ref(1), { spo: survey }]]));
    const {
      transactions: [tx],
    } = await buildAll(pool, [vote]);
    expect(tx.votes[0]).toMatchObject({
      surveyStatus: 'included',
      survey: { txHash: survey.txHash, index: 4, source: 'platform' },
    });
    const built = C.FixedTransaction.from_hex(tx.file.envelope.cborHex);
    const fields = built
      .auxiliary_data()
      .metadata()
      .get(label)
      .as_list()
      .get(1)
      .as_list();
    expect(fields.len()).toBe(1);
    const response = fields.get(0).as_map();
    expect(response.get_i32(2).as_int().as_i32()).toBe(1);
    expect(
      Buffer.from(response.get_i32(3).as_list().get(1).as_bytes()).toString(
        'hex',
      ),
    ).toBe(poolKey.to_public().hash().to_hex());
    expect(
      response.get_i32(4).as_list().get(0).as_list().get(2).as_int().as_i32(),
    ).toBe(2);
    expect(
      Buffer.from(response.get_i32(5).as_list().get(1).as_bytes()).toString(
        'hex',
      ),
    ).toBe(vote.rationale.hash);
    expect(built.body().required_signers().to_js_value()).toContain(
      poolKey.to_public().hash().to_hex(),
    );
    const signed = await service.sign(request, tx.txHash, {
      credential: pool.credential,
      ...signerOutput(poolKey, tx.txHash),
    });
    expect(signed.state).toBe('ready');
    expect(chain.submitTransaction).not.toHaveBeenCalled();
    await expect(
      service.sendBatch(request, 'test-batch'),
    ).resolves.toMatchObject({ transactions: [{ state: 'submitted' }] });
    expect(chain.submitTransaction).toHaveBeenCalledTimes(1);
  });

  it('uses the committee vote as proof for a linked answer, without an extra signer', async () => {
    sessions.require.mockResolvedValue(committee);
    roleAssignments.mockResolvedValue(
      new Map([[ref(1), { committee: { ...survey, source: 'linked' } }]]),
    );
    actions.set(ref(1), { type: 'treasury_withdrawals', expiration: 500 });
    const {
      transactions: [tx],
    } = await buildAll(committee, [vote]);
    const built = C.FixedTransaction.from_hex(tx.file.envelope.cborHex);
    expect(built.body().required_signers()?.to_js_value() ?? []).not.toContain(
      hotKey.to_public().hash().to_hex(),
    );
    expect(
      built
        .auxiliary_data()
        .metadata()
        .get(label)
        .as_list()
        .get(1)
        .as_list()
        .get(0)
        .as_map()
        .get_i32(2)
        .as_int()
        .as_i32(),
    ).toBe(2);
  });

  it('does not attach a survey when unavailable or opted out', async () => {
    const {
      transactions: [missing],
    } = await buildAll(pool, [vote]);
    expect(missing.votes[0]).toMatchObject({
      surveyStatus: 'unavailable',
      survey: null,
    });
    expect(
      C.FixedTransaction.from_hex(missing.file.envelope.cborHex)
        .auxiliary_data()
        ?.metadata()
        ?.get(label),
    ).toBeUndefined();
    roleAssignments
      .mockClear()
      .mockResolvedValue(new Map([[ref(1), { spo: survey }]]));
    const {
      transactions: [skipped],
    } = await buildAll(pool, [{ ...vote, includeSurvey: false }]);
    expect(skipped.votes[0]).toMatchObject({
      surveyStatus: 'opted_out',
      survey: null,
    });
    expect(
      C.FixedTransaction.from_hex(skipped.file.envelope.cborHex)
        .auxiliary_data()
        ?.metadata()
        ?.get(label),
    ).toBeUndefined();
    expect(roleAssignments).not.toHaveBeenCalled();
  });

  it('does not silently add an answer when a survey appears after review', async () => {
    const input = plan(pool, [vote]);
    roleAssignments.mockResolvedValue(new Map([[ref(1), { spo: survey }]]));
    await expect(
      service.build(request, { ...input, groups: [[ref(1)]] }),
    ).rejects.toMatchObject({ response: { code: 'vote_survey_changed' } });
    expect(rows.size).toBe(0);
  });
});

it('resumes a partially submitted batch without broadcasting accepted members twice', async () => {
  chain.getEpochParameters.mockResolvedValue({
    ...parameters,
    max_tx_size: 850,
  });
  for (let n = 3; n <= 6; n++)
    actions.set(ref(n), { type: 'info_action', expiration: 501 });
  const { transactions } = await buildAll(
    pool,
    [3, 4, 5, 6].map((n) => ({
      action: ref(n),
      choice: 'abstain' as const,
      rationale: anchor,
    })),
  );
  expect(transactions.length).toBeGreaterThan(1);
  for (const tx of transactions)
    await service.sign(request, tx.txHash, {
      credential: pool.credential,
      ...signerOutput(poolKey, tx.txHash),
    });
  rows.get(transactions[0].txHash).state = 'submitted';
  const result = await service.sendBatch(request, 'test-batch');
  expect(result.transactions.every((tx) => tx.state === 'submitted')).toBe(
    true,
  );
  expect(chain.submitTransaction).toHaveBeenCalledTimes(
    transactions.length - 1,
  );
  await service.sendBatch(request, 'test-batch');
  expect(chain.submitTransaction).toHaveBeenCalledTimes(
    transactions.length - 1,
  );
});

describe('read queue', () => {
  beforeEach(async () => {
    gateway.openActions.mockResolvedValue([
      ...(await gateway.byIds([...actions.keys()])).values(),
    ]);
    sentiment.vote.mockResolvedValue('yes');
    sentiment.read.mockResolvedValue({
      pool: {
        signals: 2,
        counts: { yes: 2, no: 0, abstain: 0 },
        measuredAmong: 5,
        flags: { closeLeadPoints: null },
      },
      network: {
        signals: 4,
        counts: { yes: 2, no: 2, abstain: 0 },
        measuredAmong: 10,
        flags: { closeLeadPoints: 0 },
      },
    });
    poolDetails.getPool.mockResolvedValue({
      live_delegators: 5,
      live_stake: '10000000',
    });
    poolDetails.getPoolMetadata.mockResolvedValue({
      name: 'Pool',
      ticker: 'POOL',
    });
  });

  it('uses pool sentiment and the authenticated pool for pool facts and votes', async () => {
    const result = await service.queue(request, true);
    expect(result).toMatchObject({
      totalLive: 2,
      pool: { name: 'Pool', delegators: 5, stakeLovelace: '10000000' },
    });
    expect(result.actions[0]).toMatchObject({
      vote: 'yes',
      signals: { count: 2, measuredAmong: 5, tooClose: false },
    });
    expect(sentiment.vote).toHaveBeenCalledWith(ref(1), 'spo', pool.credential);
    expect(poolDetails.getPool).toHaveBeenCalledExactlyOnceWith(
      pool.credential,
    );
  });

  it('uses network sentiment for committee members without requesting pool data', async () => {
    sessions.require.mockResolvedValue(committee);
    const result = await service.queue(request, true);
    expect(result).toMatchObject({ pool: null });
    expect(result.actions[0]).toMatchObject({
      signals: { count: 4, measuredAmong: 10, tooClose: true },
    });
    expect(poolDetails.getPool).not.toHaveBeenCalled();
  });

  it('keeps unavailable enrichment distinct from a missing vote or zero sentiment', async () => {
    sentiment.vote.mockRejectedValue(new Error('unavailable'));
    sentiment.read.mockRejectedValue(new Error('unavailable'));
    poolDetails.getPool.mockRejectedValue(new Error('unavailable'));
    poolDetails.getPoolMetadata.mockRejectedValue(new Error('unavailable'));
    const result = await service.queue(request, true);
    expect(result.actions[0]).toMatchObject({ vote: undefined, signals: null });
    expect(result).toMatchObject({
      pool: { name: null, delegators: null, stakeLovelace: null },
    });
  });

  it('does not claim unknown parameter eligibility means the pool cannot vote', async () => {
    actions.set(ref(3), { type: 'parameter_change', expiration: 501 });
    gateway.openActions.mockResolvedValue([
      ...(await gateway.byIds([...actions.keys()])).values(),
    ]);
    await expect(service.queue(request, true)).rejects.toMatchObject({
      response: { code: 'chain_unavailable' },
      status: 503,
    });
  });
});
