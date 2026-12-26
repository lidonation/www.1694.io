import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import * as cbor from 'cbor';
import { bech32 } from 'bech32';
import { ConfigService } from '@nestjs/config';
import { HttpException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { expect, test, vi } from 'vitest';
import { Cip179Surveys1796425200000 } from '../../migrations/1796425200000-Cip179Surveys';
import { VotingCenterFees1796425300000 } from '../../migrations/1796425300000-VotingCenterFees';
import { ActionSurveys1796425400000 } from '../../migrations/1796425400000-ActionSurveys';
import { RoleVoteSigning1796426200000 } from '../../migrations/1796426200000-RoleVoteSigning';
import { RoleSurveyDefinitions1796426300000 } from '../../migrations/1796426300000-RoleSurveyDefinitions';
import { VotingCenterTeams1797000100000 } from '../../migrations/1797000100000-VotingCenterTeams';
import { VotingCenterTeamMembership1797000200000 } from '../../migrations/1797000200000-VotingCenterTeamMembership';
import { NativeTeamVoteSigning1797000300000 } from '../../migrations/1797000300000-NativeTeamVoteSigning';
import { TeamVoteLifecycle1797000400000 } from '../../migrations/1797000400000-TeamVoteLifecycle';
import { SurveyBatchHolds1797200002000 } from '../../migrations/1797200002000-SurveyBatchHolds';
import { BatchGuard } from '../../action-surveys/shared/survey-batch-guard';
import { TeamMembershipService } from './team-membership.service';
import { TeamDraftStore } from './team-draft.store';
import { NativeTeamSigningStore } from './native-team-signing.store';
import { TeamVoteService } from './team-vote.service';

const url = process.env.TEAM_TEST_DB_URL ?? process.env.QUOTA_TEST_DB_URL;
const action = (n = 0) => `${'ab'.repeat(32)}#${n}`;
const protocol = {
  min_fee_a: 44,
  min_fee_b: 155381,
  key_deposit: 2000000,
  pool_deposit: 500000000,
  coins_per_utxo_size: 4310,
  max_val_size: 5000,
  max_tx_size: 16384,
};
const tagged = (prefix: string, tag: number, hash: string) =>
  bech32.encode(
    prefix,
    bech32.toWords(
      Buffer.concat([Buffer.from([tag]), Buffer.from(hash, 'hex')]),
    ),
    128,
  );
async function fixture(role: 'drep' | 'committee') {
  const schema = `team_loop_${randomUUID().replaceAll('-', '')}`;
  const admin = await new DataSource({ type: 'postgres', url }).initialize();
  await admin.query(`CREATE SCHEMA ${schema}`);
  const db = await new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  }).initialize();
  const runner = db.createQueryRunner();
  await runner.query('CREATE TABLE proposals(id text PRIMARY KEY)');
  for (const Migration of [
    Cip179Surveys1796425200000,
    VotingCenterFees1796425300000,
    ActionSurveys1796425400000,
    RoleVoteSigning1796426200000,
    RoleSurveyDefinitions1796426300000,
    VotingCenterTeams1797000100000,
    VotingCenterTeamMembership1797000200000,
    NativeTeamVoteSigning1797000300000,
    TeamVoteLifecycle1797000400000,
    SurveyBatchHolds1797200002000,
  ])
    await new Migration().up(runner);
  await runner.release();
  const signers = Array.from({ length: 4 }, () =>
    C.PrivateKey.generate_ed25519(),
  );
  const hashes = signers.map((k) => k.to_public().hash().to_hex());
  const native = (indices: number[]) => {
    const children = C.NativeScripts.new();
    for (const i of indices)
      children.add(
        C.NativeScript.new_script_pubkey(
          C.ScriptPubkey.new(signers[i].to_public().hash()),
        ),
      );
    return C.NativeScript.new_script_n_of_k(C.ScriptNOfK.new(2, children));
  };
  let script = native([0, 1, 2]);
  const credential =
    role === 'drep'
      ? C.DRep.new_script_hash(script.hash()).to_bech32(true)
      : tagged('cc_cold', 0x12, '11'.repeat(28));
  let status = 'authorized';
  let tipSlot = 100;
  let seen = false;
  let open = true;
  const platform = C.PrivateKey.generate_ed25519();
  const address = C.EnterpriseAddress.new(
    0,
    C.Credential.from_keyhash(platform.to_public().hash()),
  ).to_address();
  const inputs = Array.from({ length: 4 }, (_, i) => ({
    address: address.to_bech32(),
    tx_hash: String(i + 1).padStart(64, '0'),
    output_index: 0,
    amount: [{ unit: 'lovelace', quantity: '5000000' }],
  }));
  const chain = {
    getDRepInfo: vi.fn().mockResolvedValue({ retired: false }),
    getScript: vi.fn().mockResolvedValue({ type: 'timelock' }),
    getNativeScript: vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve({ json: JSON.parse(script.to_json()) as unknown }),
      ),
    getLatestBlock: vi.fn().mockImplementation(() =>
      Promise.resolve({
        slot: tipSlot,
        time: 1700000000 + tipSlot,
        epoch: 10,
      }),
    ),
    readGatewayGovernance: vi.fn().mockImplementation((path: string) =>
      Promise.resolve({
        epoch: 10,
        freshness: 'current',
        data:
          path === 'tip'
            ? { network: 'preview' }
            : {
                epoch: 10,
                no_confidence: false,
                members: [
                  {
                    cold_id: credential,
                    cold_has_script: false,
                    hot_id: tagged('cc_hot', 0x03, script.hash().to_hex()),
                    hot_has_script: true,
                    expiration_epoch: 12,
                    status,
                  },
                ],
              },
      }),
    ),
    getEpochParameters: vi.fn().mockResolvedValue(protocol),
    getAddressUtxos: vi.fn().mockResolvedValue(inputs),
    submitTransaction: vi
      .fn()
      .mockImplementation((tx: string) =>
        Promise.resolve(
          C.FixedTransaction.from_hex(tx).transaction_hash().to_hex(),
        ),
      ),
    getTransaction: vi
      .fn()
      .mockImplementation((hash: string) =>
        seen
          ? Promise.resolve({ hash, block: 'cc'.repeat(32) })
          : Promise.reject(new HttpException('not yet indexed', 404)),
      ),
  };
  // Provider JSON uses the timelock JSON form, not CSL's tagged JSON.
  chain.getNativeScript.mockImplementation(() =>
    Promise.resolve({
      json: {
        type: 'atLeast',
        required: 2,
        scripts: (script.hash().to_hex() === native([0, 1, 2]).hash().to_hex()
          ? [0, 1, 2]
          : [1, 2, 3]
        ).map((i) => ({ type: 'sig', keyHash: hashes[i] })),
      },
    }),
  );
  const gateway = {
    byIds: vi.fn().mockImplementation((refs: string[]) =>
      Promise.resolve(
        new Map(
          refs.map((ref) => [
            ref,
            {
              id: ref,
              tx_hash: ref.split('#')[0],
              cert_index: Number(ref.split('#')[1]),
              governance_type: 'info_action',
              expiration: 12,
              ratified_epoch: open ? null : 11,
              enacted_epoch: null,
              dropped_epoch: null,
              expired_epoch: null,
              submitted_at: null,
            },
          ]),
        ),
      ),
    ),
    anchorOrThrow: vi.fn().mockResolvedValue({ state: 'absent' }),
    epochBounds: vi
      .fn()
      .mockResolvedValue(
        new Map([
          [12, { end: new Date((1700000000 + 1000000) * 1000).toISOString() }],
        ]),
      ),
  };
  const config = new ConfigService({
    CARDANO_NETWORK: 'preview',
    VOTING_CENTER_PLATFORM_PAYMENT_KEY: platform.to_bech32(),
  });
  const members = new TeamMembershipService(db, chain as never, config);
  const drafts = new TeamDraftStore(db);
  const store = new NativeTeamSigningStore(db);
  const ipfs = {
    uploadAttachmentToIPFS: vi
      .fn()
      .mockResolvedValue({ ipfs_hash: 'bafy' + 'a'.repeat(55) }),
  };
  const roleAssignments = vi
    .fn()
    .mockImplementation(() => Promise.resolve(new Map()));
  const service = new TeamVoteService(
    members,
    store,
    chain as never,
    gateway as never,
    {
      currentSlot: () => Promise.resolve(tipSlot),
      roleAssignments,
    } as never,
    ipfs as never,
    config,
    { configuredNetworkId: () => 0 } as never,
  );
  const sessions = signers.map((key, i) => ({
    stakeKey: C.RewardAddress.new(
      0,
      C.Credential.from_keyhash(key.to_public().hash()),
    )
      .to_address()
      .to_bech32(),
    sessionId: `session-${i}`,
  }));
  async function join(i: number) {
    const key = signers[i];
    const address = C.EnterpriseAddress.new(
      0,
      C.Credential.from_keyhash(key.to_public().hash()),
    ).to_address();
    const challenge = await members.challenge(credential, sessions[i], {
      kind: 'payment',
      identifier: address.to_bech32(),
    });
    const header = await cbor.encodeAsync(
      new Map<string | number, unknown>([
        [1, -8],
        ['address', Buffer.from(address.to_bytes())],
      ]),
    );
    const payload = Buffer.from(challenge.dataHex, 'hex');
    const signature = key.sign(
      await cbor.encodeAsync(['Signature1', header, Buffer.alloc(0), payload]),
    );
    const cose = await cbor.encodeAsync([
      header,
      new Map(),
      payload,
      Buffer.from(signature.to_bytes()),
    ]);
    const publicKey = await cbor.encodeAsync(
      new Map<number, unknown>([
        [1, 1],
        [3, -8],
        [-1, 6],
        [-2, Buffer.from(key.to_public().as_bytes())],
      ]),
    );
    await members.join(credential, sessions[i], {
      id: challenge.id,
      key: publicKey.toString('hex'),
      signature: cose.toString('hex'),
    });
  }
  await join(0);
  await join(1);
  const team = { network: 'preview' as const, role, credential };
  async function approve(ref = action()) {
    for (const [actor, command] of [
      [
        0,
        {
          type: 'save',
          baseRevision: 0,
          choice: 'yes',
          rationale: 'approved rationale',
        },
      ],
      [0, { type: 'request-approval', baseRevision: 1 }],
      [1, { type: 'approve', baseRevision: 2 }],
    ] as const)
      expect(
        (await drafts.change(team, ref, sessions[actor].stakeKey, command)).ok,
      ).toBe(true);
  }
  const build = (ref = action(), revision = 3) =>
    service.build(credential, sessions[0], ref, {
      revision,
      includeSurvey: false,
      namedSigners: [],
    });
  async function witness(txId: string, i: number, ref = action()) {
    const state = await service.status(credential, sessions[i], ref, txId);
    if (!('unsignedTx' in state) || typeof state.unsignedTx !== 'string')
      throw new Error('Unsigned transaction unavailable');
    const tx = C.FixedTransaction.from_hex(state.unsignedTx);
    return service.addWitness(
      credential,
      sessions[i],
      ref,
      txId,
      C.make_vkey_witness(tx.transaction_hash(), signers[i]).to_hex(),
    );
  }
  return {
    schema,
    db,
    team,
    service,
    members,
    drafts,
    chain,
    ipfs,
    roleAssignments,
    credential,
    sessions,
    hashes,
    join,
    approve,
    build,
    witness,
    rotate: () => {
      script = native([1, 2, 3]);
    },
    retire: () => {
      status = 'resigned';
    },
    tick: (slot: number) => {
      tipSlot = slot;
    },
    confirm: () => {
      seen = true;
    },
    close: () => {
      open = false;
    },
    cleanup: async () => {
      await db.destroy();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.destroy();
    },
  };
}

test.skipIf(!url).each(['drep', 'committee'] as const)(
  '%s: approved build, independent signing, idempotent submit and confirmation',
  async (role) => {
    const f = await fixture(role);
    try {
      await f.approve();
      await f.approve(action(1));
      const builds = await Promise.allSettled([f.build(), f.build()]);
      expect(builds.filter((b) => b.status === 'fulfilled')).toHaveLength(1);
      const built = builds.find((b) => b.status === 'fulfilled');
      if (built?.status !== 'fulfilled') throw new Error('Build failed');
      const a = built.value;
      const b = await f.build(action(1));
      expect(a.txId).not.toBe(b.txId);
      await expect(
        f.service.submit(f.credential, f.sessions[0], action(), a.txId),
      ).rejects.toMatchObject({ status: 409 });
      expect(await f.witness(a.txId, 0)).toMatchObject({ state: 'collecting' });
      expect(await f.witness(a.txId, 1)).toMatchObject({ state: 'ready' });
      await f.witness(b.txId, 0, action(1));
      await expect(
        f.service.submit(f.credential, f.sessions[2], action(), a.txId),
      ).rejects.toMatchObject({ status: 403 });
      const sends = await Promise.all([
        f.service.submit(f.credential, f.sessions[0], action(), a.txId),
        f.service.submit(f.credential, f.sessions[1], action(), a.txId),
      ]);
      expect(
        sends.every((s) => ['pending', 'submitted'].includes(s.state)),
      ).toBe(true);
      expect(f.chain.submitTransaction).toHaveBeenCalledTimes(1);
      expect(
        await f.service.status(f.credential, f.sessions[0], action(1), b.txId),
      ).toMatchObject({ state: 'collecting' });
      const sent = C.FixedTransaction.from_hex(
        String(f.chain.submitTransaction.mock.calls[0][0]),
      );
      expect(sent.witness_set().vkeys()?.len()).toBe(3);
      expect(String(f.ipfs.uploadAttachmentToIPFS.mock.calls[0][0])).toContain(
        'approved rationale',
      );
      f.confirm();
      expect(
        await f.service.status(f.credential, f.sessions[0], action(), a.txId),
      ).toMatchObject({ state: 'confirmed' });
      expect(
        (await f.drafts.read(f.team, action(), f.sessions[0].stakeKey))?.state,
      ).toBe('voted');
    } finally {
      await f.cleanup();
    }
  },
  30000,
);

test.skipIf(!url)(
  'a team vote avoids funds held by a survey batch from another process',
  async () => {
    const f = await fixture('drep');
    const publisher = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${f.schema}` },
    }).initialize();
    const ref = (i: number) => `${String(i).padStart(64, '0')}#0`;
    try {
      await new BatchGuard().hold(publisher, f.credential, {
        hash: 'survey-batch',
        unsignedTx: '',
        inputs: [ref(1), ref(2), ref(3)],
        ttl: 101,
      });
      await f.approve();
      const { txId } = await f.build();
      expect(
        await f.db.query(
          'SELECT fee_inputs FROM voting_center_fee_transaction WHERE tx_hash=$1',
          [txId],
        ),
      ).toEqual([{ fee_inputs: [ref(4)] }]);
    } finally {
      await publisher.destroy();
      await f.cleanup();
    }
  },
  30000,
);

test.skipIf(!url)(
  'expiry/rebuild, closed-action refusal, unknown outcome and no double send',
  async () => {
    const f = await fixture('drep');
    try {
      await f.approve();
      const old = await f.build();
      await f.witness(old.txId, 0);
      f.tick(old.expiresSlot);
      expect(
        await f.service.status(f.credential, f.sessions[0], action(), old.txId),
      ).toMatchObject({ state: 'expired' });
      const built = await f.build(action(), 4);
      expect(built.txId).not.toBe(old.txId);
      await f.witness(built.txId, 0);
      await f.witness(built.txId, 1);
      f.chain.submitTransaction.mockRejectedValueOnce(
        new Error('timeout after send'),
      );
      expect(
        await f.service.submit(
          f.credential,
          f.sessions[0],
          action(),
          built.txId,
        ),
      ).toMatchObject({ state: 'pending' });
      expect(
        await f.service.submit(
          f.credential,
          f.sessions[1],
          action(),
          built.txId,
        ),
      ).toMatchObject({ state: 'pending' });
      expect(f.chain.submitTransaction).toHaveBeenCalledTimes(1);
      f.confirm();
      expect(
        await f.service.status(
          f.credential,
          f.sessions[0],
          action(),
          built.txId,
        ),
      ).toMatchObject({ state: 'confirmed' });
      f.close();
      await expect(f.build(action(1))).rejects.toMatchObject({ status: 404 });
    } finally {
      await f.cleanup();
    }
  },
  30000,
);

test.skipIf(!url)(
  'committee rotation preserves draft and explicit grants but invalidates old signing authority atomically',
  async () => {
    const f = await fixture('committee');
    try {
      await f.approve();
      const old = await f.build();
      await f.witness(old.txId, 0);
      const invite = await f.members.invite(f.credential, f.sessions[1], {
        stakeAddress: f.sessions[0].stakeKey,
        roles: ['drafter'],
      });
      await f.members.accept(f.credential, f.sessions[0], invite.id);
      f.rotate();
      await f.members.context(f.credential, f.sessions[0], false);
      const draft = await f.drafts.read(
        f.team,
        action(),
        f.sessions[0].stakeKey,
      );
      expect(draft).toMatchObject({
        state: 'approved',
        rationale: 'approved rationale',
      });
      expect(
        await f.service.status(f.credential, f.sessions[0], action(), old.txId),
      ).toMatchObject({ state: 'discarded' });
      await expect(
        f.service.submit(f.credential, f.sessions[0], action(), old.txId),
      ).rejects.toMatchObject({ status: 403 });
      const [member] = await f.db.query<{ roles: string[] }[]>(
        `SELECT roles FROM voting_center_team_member WHERE subject=$1`,
        [f.sessions[0].stakeKey],
      );
      expect(member.roles).toEqual(['drafter']);
      await f.join(3);
      f.retire();
      await expect(
        f.members.context(f.credential, f.sessions[1], true),
      ).rejects.toMatchObject({ status: 403 });
      expect(
        await f.members.context(f.credential, f.sessions[1], false),
      ).toMatchObject({ drep: { retired: true } });
      expect(f.chain.submitTransaction).not.toHaveBeenCalled();
    } finally {
      await f.cleanup();
    }
  },
  30000,
);

test.skipIf(!url)(
  'rejects stale inputs, lost approvals and closed actions before sending or signing funding',
  async () => {
    const f = await fixture('drep');
    try {
      await f.approve();
      const built = await f.build();
      await f.witness(built.txId, 0);
      await f.witness(built.txId, 1);
      f.chain.getAddressUtxos.mockResolvedValueOnce([]);
      await expect(
        f.service.submit(f.credential, f.sessions[0], action(), built.txId),
      ).rejects.toMatchObject({ status: 409 });
      await f.db.query(
        `UPDATE voting_center_team_member SET roles=ARRAY['drafter'] WHERE subject=$1`,
        [f.sessions[1].stakeKey],
      );
      await expect(
        f.service.submit(f.credential, f.sessions[0], action(), built.txId),
      ).rejects.toMatchObject({ status: 409 });
      f.close();
      await expect(
        f.service.addWitness(
          f.credential,
          f.sessions[0],
          action(),
          built.txId,
          'aa',
        ),
      ).rejects.toMatchObject({ status: 404 });
      expect(f.chain.submitTransaction).not.toHaveBeenCalled();
      const [reservation] = await f.db.query<{ state: string }[]>(
        `SELECT state FROM voting_center_fee_transaction WHERE tx_hash=$1`,
        [built.txId],
      );
      expect(reservation.state).toBe('draft');
    } finally {
      await f.cleanup();
    }
  },
  30000,
);

test.skipIf(!url)(
  'keeps read-only reasons dated and private, and does not treat provider errors as expiry',
  async () => {
    const f = await fixture('committee');
    try {
      await f.approve();
      const built = await f.build();
      await f.witness(built.txId, 0);
      await f.witness(built.txId, 1);
      f.chain.submitTransaction.mockRejectedValueOnce(new Error('uncertain'));
      await f.service.submit(f.credential, f.sessions[0], action(), built.txId);
      f.tick(built.expiresSlot + 121);
      f.chain.getTransaction.mockRejectedValueOnce(
        new HttpException('gateway unavailable', 503),
      );
      await expect(
        f.service.status(f.credential, f.sessions[0], action(), built.txId),
      ).rejects.toMatchObject({ status: 503 });
      const [row] = await f.db.query<{ state: string }[]>(
        `SELECT state FROM voting_center_team_signing WHERE tx_id=$1`,
        [built.txId],
      );
      expect(row.state).toBe('pending');
      expect(
        await f.service.status(
          f.credential,
          f.sessions[0],
          action(),
          built.txId,
        ),
      ).toMatchObject({ state: 'expired' });
      f.retire();
      const first = await f.members.read(f.credential, f.sessions[0]);
      const second = await f.members.read(f.credential, f.sessions[0]);
      expect(first.readOnly?.reason).toBe('resigned');
      expect(first.readOnly?.since).toBeInstanceOf(Date);
      expect(second.readOnly).toEqual(first.readOnly);
      await expect(
        f.members.read(f.credential, f.sessions[2]),
      ).rejects.toMatchObject({ status: 404 });
    } finally {
      await f.cleanup();
    }
  },
  30000,
);

test.skipIf(!url)(
  'editing a signing draft atomically releases only its unsent funding reservation',
  async () => {
    const f = await fixture('drep');
    try {
      await f.approve();
      const built = await f.build();
      expect(
        await f.drafts.change(f.team, action(), f.sessions[0].stakeKey, {
          type: 'save',
          baseRevision: 4,
          choice: 'no',
          rationale: 'changed',
          confirmReset: true,
        }),
      ).toMatchObject({ ok: true });
      expect(
        await f.db.query(
          `SELECT 1 FROM voting_center_fee_transaction WHERE tx_hash=$1`,
          [built.txId],
        ),
      ).toHaveLength(0);
      expect(
        await f.service.status(
          f.credential,
          f.sessions[0],
          action(),
          built.txId,
        ),
      ).toMatchObject({ state: 'discarded' });
      expect(f.chain.submitTransaction).not.toHaveBeenCalled();
    } finally {
      await f.cleanup();
    }
  },
  30000,
);

test.skipIf(!url).each(['drep', 'committee'] as const)(
  '%s: resolves a platform survey, binds the approved rationale and enforces named signers',
  async (role) => {
    const f = await fixture(role);
    try {
      await f.approve();
      const hash = 'dd'.repeat(32);
      const survey = {
        txHash: hash,
        index: 0,
        source: 'platform',
        question: 0,
        options: { yes: 0, no: 1, abstain: 2 },
      };
      f.roleAssignments.mockResolvedValue(
        new Map([[action(), { drep: survey, committee: survey }]]),
      );
      await expect(
        f.service.build(f.credential, f.sessions[0], action(), {
          revision: 3,
          includeSurvey: true,
          namedSigners: [],
        }),
      ).rejects.toMatchObject({ status: 422 });
      const built = await f.service.build(
        f.credential,
        f.sessions[0],
        action(),
        {
          revision: 3,
          includeSurvey: true,
          namedSigners: f.hashes.slice(0, 2),
        },
      );
      const result = await f.service.status(
        f.credential,
        f.sessions[0],
        action(),
        built.txId,
      );
      if (!('unsignedTx' in result) || typeof result.unsignedTx !== 'string')
        throw new Error('Unsigned transaction unavailable');
      const tx = C.FixedTransaction.from_hex(result.unsignedTx);
      const named = tx.body().required_signers();
      expect(
        Array.from({ length: named.len() }, (_, i) =>
          named.get(i).to_hex(),
        ).sort(),
      ).toEqual(f.hashes.slice(0, 2).sort());
      const procedures = tx.body().voting_procedures();
      const voter = procedures.get_voters().get(0);
      const id = procedures.get_governance_action_ids_by_voter(voter).get(0);
      const anchor = procedures.get(voter, id).anchor();
      const payload = f.ipfs.uploadAttachmentToIPFS.mock.calls.at(
        -1,
      )[0] as Buffer;
      const { blake2bHex } = await import('blakejs');
      expect(anchor.anchor_data_hash().to_hex()).toBe(
        blake2bHex(payload, undefined, 32),
      );
      expect(tx.auxiliary_data()?.metadata()?.len()).toBeGreaterThan(0);
      await f.join(2);
      await expect(f.witness(built.txId, 2)).rejects.toMatchObject({
        status: 422,
      });
      await f.witness(built.txId, 0);
      expect(await f.witness(built.txId, 1)).toMatchObject({ state: 'ready' });
    } finally {
      await f.cleanup();
    }
  },
  30000,
);

test.skipIf(!url)(
  'rolls back unused lifecycle schema and refuses destructive rollback after use',
  async () => {
    const f = await fixture('drep');
    const runner = f.db.createQueryRunner();
    try {
      const migration = new TeamVoteLifecycle1797000400000();
      await migration.down(runner);
      await migration.up(runner);
      await f.approve();
      await f.build();
      await runner.startTransaction();
      await expect(migration.down(runner)).rejects.toThrow();
      await runner.rollbackTransaction();
      expect(
        await f.db.query(`SELECT 1 FROM voting_center_team_signing`),
      ).toHaveLength(1);
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
      await f.cleanup();
    }
  },
  30000,
);
