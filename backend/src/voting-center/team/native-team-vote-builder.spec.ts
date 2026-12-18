import { VotingCenterFees1796425300000 } from '../../migrations/1796425300000-VotingCenterFees';
import { TeamVoteLifecycle1797000400000 } from '../../migrations/1797000400000-TeamVoteLifecycle';
import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { expect, test, vi } from 'vitest';
import { DataSource } from 'typeorm';
import { VotingCenterTeams1797000100000 } from '../../migrations/1797000100000-VotingCenterTeams';
import { VotingCenterTeamMembership1797000200000 } from '../../migrations/1797000200000-VotingCenterTeamMembership';
import { NativeTeamVoteSigning1797000300000 } from '../../migrations/1797000300000-NativeTeamVoteSigning';
import { NativeTeamSigningStore } from './native-team-signing.store';
import { TeamDraftStore } from './team-draft.store';
import { buildNativeTeamVote } from './native-team-vote-builder';
import { collectNativeVoteWitnesses } from './native-vote-witnesses';

const keys = Array.from({ length: 4 }, (_, i) =>
  C.PrivateKey.from_normal_bytes(new Uint8Array(32).fill(i + 10)),
);
const hashes = keys.map((key) => key.to_public().hash().to_hex());
const members = C.NativeScripts.new();
for (const key of keys.slice(0, 3))
  members.add(
    C.NativeScript.new_script_pubkey(
      C.ScriptPubkey.new(key.to_public().hash()),
    ),
  );
const threshold = C.NativeScript.new_script_n_of_k(
  C.ScriptNOfK.new(2, members),
);
const children = C.NativeScripts.new();
children.add(threshold);
children.add(
  C.NativeScript.new_timelock_expiry(
    C.TimelockExpiry.new_timelockexpiry(C.BigNum.from_str('180')),
  ),
);
const script = C.NativeScript.new_script_all(C.ScriptAll.new(children));
const platform = C.EnterpriseAddress.new(
  0,
  C.Credential.from_keyhash(keys[3].to_public().hash()),
).to_address();
const input = C.TransactionUnspentOutput.new(
  C.TransactionInput.new(C.TransactionHash.from_hex('01'.repeat(32)), 0),
  C.TransactionOutput.new(platform, C.Value.new(C.BigNum.from_str('5000000'))),
);
const options = {
  action: `${'ab'.repeat(32)}#0`,
  choice: 'yes' as const,
  script,
  rationale: { url: `ipfs://bafy${'a'.repeat(55)}`, hash: 'ab'.repeat(32) },
  survey: null,
  namedSigners: [],
  platformAddress: platform,
  inputs: [input],
  tipSlot: 100,
  deadlineSlot: 200,
  protocol: {
    min_fee_a: 44,
    min_fee_b: 155381,
    key_deposit: 2000000,
    pool_deposit: 500000000,
    coins_per_utxo_size: 4310,
    max_val_size: 5000,
    max_tx_size: 16384,
  },
};

test('balances a sponsored 2-of-3 native vote, bounds ttl, and pays for all witnesses', () => {
  vi.stubEnv('CARDANO_NETWORK', 'preview');
  const built = buildNativeTeamVote(options);
  vi.unstubAllEnvs();
  expect(built.ttl).toBe(180);
  const tx = C.FixedTransaction.from_hex(built.unsignedTx);
  expect(tx.body().required_signers()?.len() ?? 0).toBe(0);
  expect(tx.body().outputs().get(0).address().to_hex()).toBe(platform.to_hex());
  expect(
    BigInt(tx.body().outputs().get(0).amount().coin().to_str()) +
      BigInt(tx.body().fee().to_str()),
  ).toBe(5_000_000n);
  const witness = (index: number) =>
    C.make_vkey_witness(tx.transaction_hash(), keys[index]).to_hex();
  const progress = (tipSlot: number, indices: number[]) =>
    collectNativeVoteWitnesses({
      unsignedTx: built.unsignedTx,
      scriptHash: script.hash().to_hex(),
      tipSlot,
      witnessCbors: indices.map(witness),
      fundingKeyHashes: [hashes[3]],
    });
  expect(progress(110, [0, 3]).state).toBe('collecting');
  expect(progress(180, [0, 3])).toEqual({ state: 'expired' });
  const signed = progress(110, [0, 1, 2, 3]);
  expect(signed.state).toBe('complete');
  if (signed.state !== 'complete')
    throw new Error('Expected signed transaction');
  const complete = C.Transaction.from_hex(signed.signedTx);
  expect(
    complete.auxiliary_data()?.metadata()?.get(C.BigNum.from_str('16940')),
  ).toBeDefined();
  expect(complete.body().auxiliary_data_hash().to_hex()).toBe(
    C.hash_auxiliary_data(complete.auxiliary_data()).to_hex(),
  );
  const fee = C.min_fee(
    complete,
    C.LinearFee.new(C.BigNum.from_str('44'), C.BigNum.from_str('155381')),
  );
  expect(BigInt(complete.body().fee().to_str())).toBeGreaterThanOrEqual(
    BigInt(fee.to_str()),
  );
});

test('requires exactly the named keys only for required-signers survey proof', () => {
  const survey = {
    txHash: 'bb'.repeat(32),
    index: 0,
    question: 0,
    options: { yes: 0, no: 1, abstain: 2 },
    source: 'pinned' as const,
  };
  expect(() =>
    buildNativeTeamVote({ ...options, survey, namedSigners: [hashes[0]] }),
  ).toThrow('native_script_unsatisfied');
  expect(() =>
    buildNativeTeamVote({ ...options, namedSigners: [hashes[0], hashes[1]] }),
  ).toThrow('invalid_named_signer');
  const built = buildNativeTeamVote({
    ...options,
    survey,
    namedSigners: [hashes[0], hashes[1]],
  });
  const tx = C.FixedTransaction.from_hex(built.unsignedTx);
  expect(tx.body().required_signers()?.to_js_value().sort()).toEqual(
    hashes.slice(0, 2).sort(),
  );
  expect(
    tx.auxiliary_data()?.metadata()?.get(C.BigNum.from_str('17')),
  ).toBeDefined();
});

const databaseUrl = process.env.TEAM_TEST_DB_URL;
test.skipIf(!databaseUrl)(
  'persists witnesses across instances and rebuilds an expired half-signed vote from its approval',
  async () => {
    const schema = `native_${randomUUID().replaceAll('-', '')}`;
    const admin = await new DataSource({
      type: 'postgres',
      url: databaseUrl,
    }).initialize();
    const db = new DataSource({
      type: 'postgres',
      url: databaseUrl,
      extra: { options: `-c search_path=${schema}` },
    });
    const role = 'drep' as const;
    const team = {
      network: 'preview' as const,
      role,
      credential: C.DRep.new_script_hash(script.hash()).to_bech32(true),
    };
    const scope = [team.network, team.role, team.credential];
    try {
      await admin.query(`CREATE SCHEMA ${schema}`);
      await db.initialize();
      const runner = db.createQueryRunner();
      try {
        await new VotingCenterFees1796425300000().up(runner);
        await new VotingCenterTeams1797000100000().up(runner);
        await new VotingCenterTeamMembership1797000200000().up(runner);
        await new NativeTeamVoteSigning1797000300000().up(runner);
        await new TeamVoteLifecycle1797000400000().up(runner);
      } finally {
        await runner.release();
      }
      await db.query(
        `INSERT INTO voting_center_team(network,role,credential) VALUES($1,$2,$3)`,
        scope,
      );
      for (const [index, subject] of ['first', 'second'].entries()) {
        await db.query(
          `INSERT INTO voting_center_team_member VALUES($1,$2,$3,$4,ARRAY['signer'])`,
          [...scope, subject],
        );
        await db.query(
          `INSERT INTO voting_center_team_signer VALUES($1,$2,$3,$4,$5)`,
          [...scope, subject, hashes[index]],
        );
      }
      const drafts = new TeamDraftStore(db);
      await drafts.change(team, options.action, 'first', {
        type: 'save',
        baseRevision: 0,
        choice: 'yes',
        rationale: 'why',
      });
      await drafts.change(team, options.action, 'first', {
        type: 'request-approval',
        baseRevision: 1,
      });
      await drafts.change(team, options.action, 'second', {
        type: 'approve',
        baseRevision: 2,
      });
      const context = {
        team,
        action: options.action,
        subject: 'first',
        tipSlot: 100,
      };
      const store = new NativeTeamSigningStore(db);
      const restart = new NativeTeamSigningStore(db);
      const first = buildNativeTeamVote({ ...options, deadlineSlot: 120 });
      const start = () => Promise.resolve(first);
      await expect(store.start(context, 2, start)).rejects.toMatchObject({
        status: 409,
      });
      const keyTeam = {
        ...team,
        credential: C.DRep.new_key_hash(keys[0].to_public().hash()).to_bech32(
          true,
        ),
      };
      await expect(
        store.start({ ...context, team: keyTeam }, 3, start),
      ).rejects.toMatchObject({ status: 422 });
      await db.query(
        `UPDATE voting_center_team_member SET roles=ARRAY['drafter'] WHERE subject='second'`,
      );
      await expect(store.start(context, 3, start)).rejects.toMatchObject({
        status: 409,
      });
      await db.query(
        `UPDATE voting_center_team_member SET roles=ARRAY['signer'] WHERE subject='second'`,
      );
      await expect(store.start(context, 3, start)).resolves.toMatchObject({
        txId: first.txHash,
        expiresSlot: 120,
      });
      const sign = (hash: string, key: number) =>
        C.make_vkey_witness(
          C.TransactionHash.from_hex(hash),
          keys[key],
        ).to_hex();
      await expect(
        store.addWitness(context, first.txHash, sign(first.txHash, 1)),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        store.addWitness(context, first.txHash, sign(first.txHash, 0)),
      ).resolves.toMatchObject({
        state: 'collecting',
        signedKeys: [hashes[0]],
      });
      await expect(
        restart.status({ ...context, subject: 'outsider' }, first.txHash),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        restart.status(context, first.txHash),
      ).resolves.toMatchObject({
        state: 'collecting',
        signedKeys: [hashes[0]],
        unsignedTx: first.unsignedTx,
      });
      const holder = db.createQueryRunner();
      await holder.startTransaction();
      try {
        await holder.query(
          `SELECT 1 FROM voting_center_team WHERE network=$1 AND role=$2 AND credential=$3 FOR UPDATE`,
          scope,
        );
        // A status poll must not queue behind team writes.
        await expect(
          Promise.race([
            restart.status(context, first.txHash),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error('status waited')), 2000),
            ),
          ]),
        ).resolves.toMatchObject({ state: 'collecting' });
      } finally {
        await holder.rollbackTransaction();
        await holder.release();
      }
      const expired = { ...context, tipSlot: 120 };
      await expect(restart.status(expired, first.txHash)).resolves.toEqual({
        txId: first.txHash,
        expiresSlot: 120,
        state: 'expired',
      });
      await expect(
        restart.addWitness(
          { ...expired, subject: 'second' },
          first.txHash,
          sign(first.txHash, 1),
        ),
      ).resolves.toEqual({ state: 'expired' });
      const next = buildNativeTeamVote({ ...options, tipSlot: 120 });
      await expect(
        restart.start(expired, 4, () => Promise.resolve(next)),
      ).resolves.toMatchObject({ txId: next.txHash });
      await expect(
        restart.addWitness(expired, first.txHash, sign(first.txHash, 0)),
      ).resolves.toEqual({ state: 'discarded' });
      await expect(
        restart.addWitness(expired, next.txHash, sign(first.txHash, 0)),
      ).rejects.toMatchObject({ status: 422 });
      await expect(
        restart.addWitness(expired, next.txHash, sign(next.txHash, 0)),
      ).resolves.toMatchObject({ state: 'collecting' });
      await expect(
        store.addWitness(
          { ...expired, subject: 'second' },
          next.txHash,
          sign(next.txHash, 1),
        ),
      ).resolves.toMatchObject({
        state: 'ready',
        signedKeys: hashes.slice(0, 2).sort(),
      });
    } finally {
      if (db.isInitialized) await db.destroy();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.destroy();
    }
  },
);

test('builds a committee native vote without silently encoding a DRep voter', () => {
  const built = buildNativeTeamVote({ ...options, role: 'committee' });
  const tx = C.FixedTransaction.from_hex(built.unsignedTx);
  expect(
    tx
      .body()
      .voting_procedures()
      .get_voters()
      .get(0)
      .to_constitutional_committee_hot_credential()
      ?.to_scripthash()
      ?.to_hex(),
  ).toBe(script.hash().to_hex());
});
