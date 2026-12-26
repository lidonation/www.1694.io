import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { BatchGuard } from '../action-surveys/shared/survey-batch-guard';
import { VotingCenterFees1796425300000 } from '../migrations/1796425300000-VotingCenterFees';
import { ActionSurveys1796425400000 } from '../migrations/1796425400000-ActionSurveys';
import { RoleVoteSigning1796426200000 } from '../migrations/1796426200000-RoleVoteSigning';
import { RoleVoteBatches1797000000000 } from '../migrations/1797000000000-RoleVoteBatches';
import { RoleVoteWalletWitness1797000001000 } from '../migrations/1797000001000-RoleVoteWalletWitness';
import { HeldDraftPurpose1797001100000 } from '../migrations/1797001100000-HeldDraftPurpose';
import { SurveyBatchHolds1797200002000 } from '../migrations/1797200002000-SurveyBatchHolds';
import { VotingCenterNotices } from '../notifications/voting-center-notices';
import { FeeStore } from './fee-store';

const databaseUrl =
  process.env.VOTING_FEE_TEST_DATABASE_URL ??
  process.env.TIMELINE_TEST_DATABASE_URL ??
  process.env.QUOTA_TEST_DB_URL;
const schema = `test_fee_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url: databaseUrl,
  extra: { options: `-c search_path=${schema}` },
});
const migration = new VotingCenterFees1796425300000();
const surveys = new ActionSurveys1796425400000();
const walletWitness = new RoleVoteWalletWitness1797000001000();
const batches = new RoleVoteBatches1797000000000();
const roleVotes = new RoleVoteSigning1796426200000();
const purpose = new HeldDraftPurpose1797001100000();
const surveyBatches = new SurveyBatchHolds1797200002000();
const store = new FeeStore(
  db,
  new VotingCenterNotices(db, new ConfigService()),
);
const identity = { role: 'delegator' as const, credential: 'fixture' };
const held = (txHash: string, feeInput: string) => ({
  txHash,
  unsignedTx: 'fixture',
  mode: 'sponsored' as const,
  feeLovelace: '190000',
  walletSigners: [],
  feeInputs: [feeInput],
  offlineSigner: 'key-hash',
  ttl: 5000,
});
const cleanup = async () => {
  const runner = db.createQueryRunner();
  try {
    await surveys.down(runner);
    await surveyBatches.down(runner);
    await purpose.down(runner);
    await walletWitness.down(runner);
    await batches.down(runner);
    await roleVotes.down(runner);
    await migration.down(runner);
    await runner.query('DROP TABLE proposals');
  } finally {
    await runner.release();
  }
};

beforeAll(async () => {
  if (!databaseUrl) return;
  await db.initialize();
  await db.query(`CREATE SCHEMA ${schema}`);
  const runner = db.createQueryRunner();
  try {
    await migration.up(runner);
    await roleVotes.up(runner);
    await batches.up(runner);
    await walletWitness.up(runner);
    await purpose.up(runner);
    await surveyBatches.up(runner);
    await runner.query('CREATE TABLE proposals (id text PRIMARY KEY)');
    await surveys.up(runner);
  } finally {
    await runner.release();
  }
});
afterAll(async () => {
  if (!db.isInitialized) return;
  try {
    await cleanup();
  } finally {
    await db.query(`DROP SCHEMA ${schema}`);
    await db.destroy();
  }
});

it.skipIf(!databaseUrl)(
  'atomically accepts ten submissions, refuses the rest, and does not bill rejected or self-pay requests',
  async () => {
    const save = async (
      txHash: string,
      mode: 'sponsored' | 'self-pay' = 'sponsored',
      feeInput = txHash,
    ) => {
      await store.save(
        identity,
        {
          txHash,
          unsignedTx: 'fixture',
          mode,
          feeLovelace: '190000',
          walletSigners: [],
          feeInputs: [feeInput],
        },
        1,
        200,
      );
      return txHash;
    };
    const hashes = await Promise.all(
      Array.from({ length: 14 }, (_, i) => save(String(i))),
    );
    const results = await Promise.allSettled(
      hashes.map((hash) => store.beginSubmission(identity, hash, 2)),
    );
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(10);
    for (const result of results)
      if (result.status === 'rejected')
        expect(result.reason).toMatchObject({
          response: { code: 'sponsorship_limit_reached' },
        });
    const first =
      hashes[results.findIndex((result) => result.status === 'fulfilled')];
    expect(await store.beginSubmission(identity, first, 3)).toBe('pending');
    expect(await store.quota(identity)).toBe(10);
    await store.release(first);
    expect(await store.quota(identity)).toBe(9);
    expect(await store.beginSubmission(identity, first, 3)).toBe('started');
    await store.advance(first, 'submitted');
    await store.release(first);
    expect(await store.quota(identity)).toBe(10);
    const second = hashes.filter(
      (_, i) => results[i].status === 'fulfilled',
    )[1];
    await store.advance(second, 'rejected');
    const next = await save('replacement');
    expect(await store.beginSubmission(identity, next, 3)).toBe('started');
    expect(
      await store.beginSubmission(identity, await save('self', 'self-pay'), 3),
    ).toBe('started');
    expect(await store.quota(identity)).toBe(10);
    const other = {
      role: 'delegator' as const,
      credential: 'another credential',
    };
    await store.save(
      other,
      {
        txHash: 'conflict',
        unsignedTx: 'fixture',
        mode: 'sponsored',
        feeLovelace: '190000',
        walletSigners: [],
        feeInputs: [next],
      },
      1,
      200,
    );
    await expect(
      store.beginSubmission(other, 'conflict', 4),
    ).rejects.toMatchObject({ response: { code: 'sponsorship_unavailable' } });
  },
);

it.skipIf(!databaseUrl)(
  'holds a pool vote draft until it is signed: its inputs stay reserved and only its own credential sees it',
  async () => {
    const pool = { role: 'spo' as const, credential: 'pool1held' };
    const other = { role: 'spo' as const, credential: 'pool1other' };
    const id = await store.replaceHeld(
      pool,
      [held('held-1', 'held-input')],
      10,
      'platform',
    );
    expect(await store.reserved(['held-input'], 11)).toEqual(
      new Set(['held-input']),
    );
    expect(await store.reserved(['held-input'], 11, pool)).toEqual(new Set());
    expect(await store.reserved(['held-input'], 5000)).toEqual(new Set());
    await expect(
      store.replaceHeld(other, [held('held-2', 'held-input')], 10, 'platform'),
    ).rejects.toMatchObject({ response: { code: 'sponsorship_unavailable' } });
    const drep = { role: 'drep' as const, credential: 'drep1fresh' };
    await store.save(
      drep,
      {
        txHash: 'wallet-draft',
        unsignedTx: 'fixture',
        mode: 'sponsored',
        feeLovelace: '190000',
        walletSigners: [],
        feeInputs: ['held-input'],
      },
      10,
      310,
    );
    await expect(
      store.beginSubmission(drep, 'wallet-draft', 11),
    ).rejects.toMatchObject({ response: { code: 'sponsorship_unavailable' } });

    expect(await store.keepWitness(other, 'held-1', 'witness')).toBe(false);
    expect(await store.held(other, 11)).toEqual([]);
    expect(await store.keepWitness(pool, 'held-1', 'witness')).toBe(true);
    expect(await store.keepWitness(pool, 'held-1', 'again')).toBe(false);
    expect(await store.held(pool, 11)).toEqual([
      expect.objectContaining({
        tx_hash: 'held-1',
        offline_signer: 'key-hash',
        offline_witness: 'witness',
        state: 'draft',
      }),
    ]);
    expect(await store.held(pool, 5000)).toEqual([]);
    expect(
      await store.beginSubmission(pool, 'held-1', 11, {
        id,
        hashes: ['held-1'],
      }),
    ).toBe('started');
    expect(await store.held(pool, 5000)).toHaveLength(1);

    await store.replaceHeld(
      pool,
      [held('held-3', 'other-input')],
      10,
      'platform',
    );
    await store.replaceHeld(
      other,
      [held('held-4', 'third-input')],
      10,
      'platform',
    );
    await store.replaceHeld(pool, [], 10, 'platform');
    expect((await store.held(pool, 11)).map((row) => row.tx_hash)).toEqual([
      'held-1',
    ]);
    expect(await store.held(other, 11)).toHaveLength(1);
    expect(await store.reserved(['other-input'], 11)).toEqual(new Set());
  },
);

it.skipIf(!databaseUrl)(
  'replaces a credential’s held plan all or nothing',
  async () => {
    const member = { role: 'committee' as const, credential: 'cc_hot1plan' };
    const other = { role: 'committee' as const, credential: 'cc_hot1other' };
    const planOf = async () =>
      (await store.held(member, 11)).map((row) => row.tx_hash).sort();
    await store.replaceHeld(
      member,
      [held('plan-a1', 'plan-input-1'), held('plan-a2', 'plan-input-2')],
      10,
      'platform',
    );
    await store.replaceHeld(other, [held('other-b', 'plan-input-3')], 10);
    await expect(
      store.replaceHeld(
        member,
        [held('plan-b1', 'plan-input-1'), held('plan-b2', 'plan-input-3')],
        10,
        'platform',
      ),
    ).rejects.toMatchObject({ response: { code: 'sponsorship_unavailable' } });
    expect(await planOf()).toEqual(['plan-a1', 'plan-a2']);
    await store.replaceHeld(
      member,
      [held('plan-c1', 'plan-input-2')],
      10,
      'platform',
    );
    expect(await planOf()).toEqual(['plan-c1']);
    expect(await store.reserved(['plan-input-1'], 11)).toEqual(new Set());
  },
);

it.skipIf(!databaseUrl)(
  'holds a survey draft beside the plan when asked not to replace it',
  async () => {
    const pool = { role: 'spo' as const, credential: 'pool1beside' };
    const planOf = async () =>
      (await store.held(pool, 11)).map((row) => row.tx_hash).sort();
    await store.replaceHeld(pool, [held('vote-a', 'beside-input-1')], 10);
    const id = await store.replaceHeld(
      pool,
      [{ ...held('survey-a', 'beside-input-2'), mode: 'self-pay' }],
      10,
      undefined,
      false,
    );
    expect(await planOf()).toEqual(['survey-a', 'vote-a']);
    expect(await store.roleBatch(pool, id)).toHaveLength(1);
    await store.replaceHeld(pool, [held('vote-b', 'beside-input-3')], 10);
    expect(await planOf()).toEqual(['vote-b']);
  },
);

it.skipIf(!databaseUrl)(
  'keeps one DRep profile update beside the vote plan, replacing only its own kind',
  async () => {
    const drep = { role: 'drep' as const, credential: 'drep1purpose' };
    const planOf = async () =>
      (await store.held(drep, 11)).map((row) => row.tx_hash).sort();
    const update = (hash: string, input: string) =>
      store.replaceHeld(
        drep,
        [held(hash, input)],
        10,
        'platform',
        true,
        'drep_update',
      );
    await store.replaceHeld(drep, [held('drep-vote-a', 'purpose-input-1')], 10);
    await update('drep-update-a', 'purpose-input-2');
    expect(await planOf()).toEqual(['drep-update-a', 'drep-vote-a']);
    await update('drep-update-b', 'purpose-input-2');
    expect(await planOf()).toEqual(['drep-update-b', 'drep-vote-a']);
    await store.replaceHeld(drep, [held('drep-vote-b', 'purpose-input-3')], 10);
    expect(await planOf()).toEqual(['drep-update-b', 'drep-vote-b']);
  },
);

it.skipIf(!databaseUrl)(
  'requires the complete signed batch at reservation time',
  async () => {
    const pool = { role: 'spo' as const, credential: 'pool1batch' };
    const id = await store.replaceHeld(
      pool,
      [held('batch-1', 'input-1'), held('batch-2', 'input-2')],
      10,
      'platform',
    );
    const hashes = ['batch-1', 'batch-2'];
    await store.keepWitness(pool, 'batch-1', 'witness');
    await expect(
      store.beginSubmission(pool, 'batch-1', 11),
    ).rejects.toMatchObject({ response: { code: 'role_vote_batch_required' } });
    await expect(
      store.beginSubmission(pool, 'batch-1', 11, { id, hashes: ['batch-1'] }),
    ).rejects.toMatchObject({ response: { code: 'role_vote_plan_changed' } });
    await expect(
      store.beginSubmission(pool, 'batch-1', 11, { id, hashes }),
    ).rejects.toMatchObject({ response: { code: 'role_signature_required' } });
    expect((await store.roleBatch(pool, id)).map((row) => row.state)).toEqual([
      'draft',
      'draft',
    ]);
    await store.keepWitness(pool, 'batch-2', 'witness');
    expect(
      await store.beginSubmission(pool, 'batch-1', 11, { id, hashes }),
    ).toBe('started');
    expect(
      await store.beginSubmission(pool, 'batch-2', 11, { id, hashes }),
    ).toBe('started');
  },
);

it.skipIf(!databaseUrl)(
  'rejects a mixed-signature self-pay batch until every payment proof is kept',
  async () => {
    const pool = { role: 'spo' as const, credential: 'pool1selfpay' };
    const other = { role: 'spo' as const, credential: 'pool1other' };
    const hashes = ['self1', 'self2'];
    const id = await store.replaceHeld(
      pool,
      hashes.map((hash) => ({
        ...held(hash, ''),
        mode: 'self-pay' as const,
        feeInputs: [],
        walletSigners: ['wallet'],
      })),
      10,
    );
    for (const hash of hashes) await store.keepWitness(pool, hash, 'role');
    await store.keepWalletWitness(pool, hashes[0], 'payment');
    await store.keepWalletWitness(other, hashes[1], 'wrong-session');
    await expect(
      store.beginSubmission(pool, hashes[0], 11, { id, hashes }),
    ).rejects.toMatchObject({ response: { code: 'invalid_wallet_witness' } });
    expect((await store.roleBatch(pool, id)).map(({ state }) => state)).toEqual(
      ['draft', 'draft'],
    );
    await store.keepWalletWitness(pool, hashes[1], 'payment');
    expect(
      await store.beginSubmission(pool, hashes[0], 11, { id, hashes }),
    ).toBe('started');
    expect(await store.quota(pool)).toBe(0);
  },
);

it.skipIf(!databaseUrl)(
  'discovers only complete, unexpired sponsored batches within the exact voting identity',
  async () => {
    const pool = { role: 'spo' as const, credential: 'recovery-fixture' };
    const committee = { ...pool, role: 'committee' as const };
    const id = await store.replaceHeld(
      pool,
      [
        held('recovery-1', 'recovery-input-1'),
        held('recovery-2', 'recovery-input-2'),
      ],
      10,
      'platform',
    );
    const committeeId = await store.replaceHeld(
      committee,
      [held('recovery-3', 'recovery-input-3')],
      10,
      'platform',
    );
    expect(await store.resumableRoleBatches(pool, 11)).toEqual([
      { batchId: id, transactionCount: 2 },
    ]);
    expect(await store.resumableRoleBatches(committee, 11)).toEqual([
      { batchId: committeeId, transactionCount: 1 },
    ]);
    expect(
      await store.resumableRoleBatches({ ...pool, credential: 'other' }, 11),
    ).toEqual([]);
    expect(await store.resumableRoleBatches(pool, 5000)).toEqual([]);
    await db.query(
      'DELETE FROM voting_center_fee_transaction WHERE tx_hash = $1',
      ['recovery-2'],
    );
    expect(await store.resumableRoleBatches(pool, 11)).toEqual([]);
  },
);

it.skipIf(!databaseUrl).each([
  { state: 'pending', discoverable: true },
  { state: 'submitted', discoverable: true },
  { state: 'confirmed', discoverable: false },
  { state: 'rejected', discoverable: false },
] as const)(
  'reports a partially confirmed batch with a $state member only if it can still progress',
  async ({ state, discoverable }) => {
    const voter = {
      role: 'committee' as const,
      credential: `recovery-${state}`,
    };
    const first = `recovery-confirmed-${state}`;
    const second = `recovery-other-${state}`;
    const batchId = await store.replaceHeld(
      voter,
      [held(first, first), held(second, second)],
      10,
      'platform',
    );
    await db.query(
      'UPDATE voting_center_fee_transaction SET state = $2 WHERE tx_hash = $1',
      [first, 'confirmed'],
    );
    await db.query(
      'UPDATE voting_center_fee_transaction SET state = $2 WHERE tx_hash = $1',
      [second, state],
    );
    expect(await store.resumableRoleBatches(voter, 5000)).toEqual(
      discoverable ? [{ batchId, transactionCount: 2 }] : [],
    );
  },
);

it.skipIf(!databaseUrl)(
  'keeps the inputs of an in-flight survey batch out of sponsorship until its TTL',
  async () => {
    const voter = { role: 'delegator' as const, credential: 'survey-lock' };
    const unavailable = { response: { code: 'sponsorship_unavailable' } };
    const publisher = await new DataSource({
      type: 'postgres',
      url: databaseUrl,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    try {
      // The same credential, so only the role keeps the batch out of the allowance.
      await new BatchGuard().hold(publisher, voter.credential, {
        hash: 'survey-batch',
        unsignedTx: 'fixture',
        inputs: ['survey-input'],
        ttl: 100,
      });
    } finally {
      await publisher.destroy();
    }
    expect(await store.quota(voter)).toBe(0);
    expect(await store.reserved(['survey-input', 'free-input'], 50)).toEqual(
      new Set(['survey-input']),
    );
    expect(await store.reserved(['survey-input'], 101)).toEqual(new Set());
    await expect(
      store.replaceHeld(
        { role: 'spo', credential: 'survey-pool' },
        [held('survey-held', 'survey-input')],
        50,
        'platform',
      ),
    ).rejects.toMatchObject(unavailable);
    await store.save(
      voter,
      {
        txHash: 'survey-draft',
        unsignedTx: 'fixture',
        mode: 'sponsored',
        feeLovelace: '190000',
        walletSigners: [],
        feeInputs: ['survey-input'],
      },
      1,
      200,
    );
    await expect(
      store.beginSubmission(voter, 'survey-draft', 50),
    ).rejects.toMatchObject(unavailable);
    expect(await store.beginSubmission(voter, 'survey-draft', 101)).toBe(
      'started',
    );
  },
);
