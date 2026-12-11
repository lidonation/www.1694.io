import { randomUUID } from 'node:crypto';
import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import { DataSource } from 'typeorm';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { Cip179Surveys1796425200000 } from '../migrations/1796425200000-Cip179Surveys';
import { VotingCenterFees1796425300000 } from '../migrations/1796425300000-VotingCenterFees';
import { RoleSurveyDefinitions1796426300000 } from '../migrations/1796426300000-RoleSurveyDefinitions';
import { ActionSurveys1796425400000 } from '../migrations/1796425400000-ActionSurveys';
import type { ActionSurveysService } from '../action-surveys/action-surveys.service';
import type { CardanoSignerService } from '../auth/cardano-signer.service';
import type {
  ActionWithdrawal,
  GatewayAction,
  GatewayActions,
} from '../governance/gateway-actions';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { canonicalActionId } from '../governance/action-id';
import { DrepQueueService } from './drep-queue.service';

vi.mock('../drep/gateway-drep-names', () => ({
  gatewayDrepNames: (_chain: unknown, ids: string[]) =>
    Promise.resolve(new Map(ids.map((id) => [id, 'Ada Drep']))),
}));
vi.mock('../drep/gateway-drep-profile', () => ({
  gatewayDrepProfile: () =>
    Promise.resolve({
      status: 'found',
      detail: { amount: '17000000' },
    }),
}));

const url = process.env.VOTING_FEE_TEST_DATABASE_URL;
const schema = `test_drep_queue_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const hash = (n: number) => n.toString(16).padStart(64, '0');
const keyHash = (n: number) => n.toString(16).padStart(56, '0');
const stake = (n: number, script = false) =>
  C.RewardAddress.new(
    0,
    script
      ? C.Credential.from_scripthash(C.ScriptHash.from_hex(keyHash(n)))
      : C.Credential.from_keyhash(C.Ed25519KeyHash.from_hex(keyHash(n))),
  )
    .to_address()
    .to_bech32();
const drep = C.DRep.new_key_hash(C.Ed25519KeyHash.from_hex(keyHash(900)));
const session = drep.to_bech32(true);
const other = C.DRep.new_key_hash(
  C.Ed25519KeyHash.from_hex(keyHash(901)),
).to_bech32(true);
const DAY = 86_400_000;
const actions = new Map<string, GatewayAction>();
const withdrawals = new Map<string, ActionWithdrawal[]>();
const outage = () =>
  Promise.reject(
    new ServiceUnavailableException(
      'Governance actions are unavailable (timed out).',
    ),
  );
const gateway = {
  byIds: (refs: readonly string[]) =>
    Promise.resolve(
      new Map([...actions].filter(([ref]) => refs.includes(ref))),
    ),
  openActions: () => Promise.resolve([...actions.values()]),
  findWithPoint: (ref: string) => {
    const action = actions.get(ref);
    return Promise.resolve(
      action ? { action, updatedAt: new Date().toISOString(), epoch: 9 } : null,
    );
  },
  anchor: (a: GatewayAction) =>
    Promise.resolve(
      a.id === 'p2'
        ? { state: 'match', document: { body: { title: 'Fund the tooling' } } }
        : { state: null, document: null },
    ),
  withdrawals: vi.fn((a: GatewayAction) =>
    Promise.resolve(withdrawals.get(a.id) ?? []),
  ),
  epochBounds: vi.fn((epochs: number[]) =>
    Promise.resolve(
      new Map(
        epochs.map((e) => [
          e,
          {
            start: new Date(
              Date.UTC(2026, 11, 1) + (e - 9) * 5 * DAY,
            ).toISOString(),
            end: new Date(
              Date.UTC(2026, 11, 6) + (e - 9) * 5 * DAY,
            ).toISOString(),
          },
        ]),
      ),
    ),
  ),
};
/** Each delegator's DRep now: 1-4 and 7 (a script credential) delegate to the DRep, 5 and 6 to another. */
const delegation = new Map<string, string>(
  (
    [
      [stake(1), session],
      [stake(2), session],
      [stake(3), session],
      [stake(4), session],
      [stake(5), other],
      [stake(6), other],
      [stake(7, true), session],
    ] as const
  ).map(([address, id]) => [address, id]),
);
/** The DRep's votes per action, newest first, as the gateway's votes route lists them. */
const votes = new Map<string, Record<string, unknown>[]>();
const chain = {
  getStakeAddressInfo: (address: string) =>
    Promise.resolve({ drep_id: delegation.get(address) ?? null }),
  readGatewayGovernance: vi.fn(
    (route: string, query: Record<string, unknown>) => {
      if (route === 'votes')
        return Promise.resolve({
          data: votes.get(query.proposal as string) ?? [],
        });
      if (route === 'treasury')
        return Promise.resolve({
          data: [{ epoch: 9, treasury: '1000000000000' }],
        });
      return Promise.reject(new Error(`unexpected route ${route}`));
    },
  ),
};
const service = new DrepQueueService(
  db,
  { currentEpoch: () => Promise.resolve(9) } as ActionSurveysService,
  { configuredNetworkId: () => 0 } as CardanoSignerService,
  gateway as unknown as GatewayActions,
  chain as unknown as BlockfrostService,
);
const ref = (n: number) => `${hash(n)}#0`;
let response = 0;
async function answer(
  survey: number,
  delegator: number,
  option: number,
  slot: number,
  extra: { counted?: boolean; role?: number; script?: boolean } = {},
) {
  response += 1;
  const counted = extra.counted ?? true;
  await db.query(
    `INSERT INTO cip179_responses (tx_hash,response_index,slot,block_hash,tx_index,epoch,survey_tx_hash,survey_index,
      role,credential_kind,credential_hash,answers,counted,exclusion_reason,proof)
    VALUES ($1,0,$2,$3,0,9,$4,0,$5,$10,$6,$7,$8,$9,'required_signers')`,
    [
      hash(5000 + response),
      slot,
      hash(4000),
      hash(survey),
      extra.role ?? 3,
      keyHash(delegator),
      JSON.stringify([{ tag: 1, question: 0, option }]),
      counted,
      counted ? null : 'no_proof',
      extra.script ? 1 : 0,
    ],
  );
}
const [NO, ABSTAIN, YES] = [0, 1, 2];

beforeAll(async () => {
  if (!url) return;
  await db.initialize();
  await db.query(`CREATE SCHEMA ${schema}`);
  await db.query(`
    CREATE TABLE proposals (id text PRIMARY KEY)`);
  const runner = db.createQueryRunner();
  try {
    await new Cip179Surveys1796425200000().up(runner);
    await new VotingCenterFees1796425300000().up(runner);
    await new ActionSurveys1796425400000().up(runner);
    await new RoleSurveyDefinitions1796426300000().up(runner);
  } finally {
    await runner.release();
  }
  for (const [n, expiry, type] of [
    [1, 12, 'info_action'],
    [2, 10, 'treasury_withdrawals'],
    [3, 11, 'info_action'],
    [4, 8, 'info_action'],
  ] as const) {
    actions.set(ref(n), {
      id: `p${n}`,
      tx_hash: hash(n),
      cert_index: 0,
      governance_type: type,
      status: 'voting_open',
      deposit: '100000000000',
      return_address: null,
      submitted_epoch: 8,
      submitted_at: new Date(Date.now() - n * DAY).toISOString(),
      expiration: expiry,
      ratified_epoch: null,
      enacted_epoch: null,
      dropped_epoch: null,
      expired_epoch: null,
      anchor_url: `https://example.org/${n}.json`,
      anchor_hash: hash(3000 + n),
    });
    // Only the survey tables' foreign keys still name it; nothing reads it.
    await db.query('INSERT INTO proposals VALUES ($1)', [`p${n}`]);
  }
  withdrawals.set('p2', [
    { address: stake(20), amountLovelace: '3000000000', isScript: false },
    { address: stake(21), amountLovelace: '2000000000', isScript: false },
  ]);
  for (const [survey, proposal, end] of [
    [100, 'p2', 10],
    [200, 'p3', 11],
  ] as const) {
    await db.query(
      `INSERT INTO cip179_surveys (tx_hash,survey_index,slot,block_hash,tx_index,epoch,spec_version,eligible_roles,
        end_epoch,submission_mode,valid,title) VALUES ($1,0,100,$2,0,5,5,'{0,3}',$3,0,true,$4)`,
      [hash(survey), hash(4000), end, `Survey ${survey}`],
    );
    await db.query(
      `INSERT INTO cip179_questions (survey_tx_hash,survey_index,question_index,spec_version,type_tag,prompt,required,options,option_count,spec)
      VALUES ($1,0,0,5,1,'signal',true,'{No,Abstain,Yes}',3,'{}')`,
      [hash(survey)],
    );
    await db.query(
      `INSERT INTO voting_center_survey_pin (proposal_id,survey_tx_hash,survey_index,pinned_by) VALUES ($1,$2,0,'reviewer')`,
      [proposal, hash(survey)],
    );
  }
  // p2: 1 said No then Yes; 2 Yes; 3 No. Ignored: 5 (other DRep), 6 (moved away),
  // 4's uncounted answer and 4's answer in the DRep role; 4 then abstained;
  // 7, a script credential, said No.
  await answer(100, 1, NO, 10);
  await answer(100, 1, YES, 20);
  await answer(100, 2, YES, 30);
  await answer(100, 3, NO, 40);
  await answer(100, 5, YES, 50);
  await answer(100, 6, YES, 60);
  await answer(100, 4, NO, 70, { counted: false });
  await answer(100, 4, NO, 80, { role: 0 });
  await answer(100, 4, ABSTAIN, 90);
  await answer(100, 7, NO, 95, { script: true });
  // p3: No led when the DRep voted No at slot 500; Yes leads now.
  await answer(200, 1, NO, 400);
  await answer(200, 2, NO, 450);
  await answer(200, 3, YES, 600);
  await answer(200, 4, YES, 610);
  await answer(200, 1, YES, 620);
  votes.set(canonicalActionId(ref(3)), [
    {
      tx_hash: hash(700),
      vote: 'No',
      epoch: 9,
      slot: 500,
      voted_at: '2026-12-06T10:00:00Z',
    },
  ]);
});
afterAll(async () => {
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

test.skipIf(!url)(
  "lists live actions closing soonest first with the DRep's delegators' signals and status",
  async () => {
    const queue = await service.queue(session);
    expect(queue.drep).toEqual({
      id: session,
      name: 'Ada Drep',
      delegators: null,
      stakeLovelace: '17000000',
    });
    expect(queue.actions.map((a) => a.action)).toEqual([
      ref(2),
      ref(3),
      ref(1),
    ]);
    const [soon, voted, late] = queue.actions;
    expect(soon.submittedAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
    expect(soon).toMatchObject({
      title: 'Fund the tooling',
      type: 'treasury-withdrawal',
      expiryEpoch: 10,
      closesAt: '2026-12-11T00:00:00Z',
      signals: {
        count: 5,
        yes: 2,
        no: 2,
        abstain: 1,
        lead: null,
        tooClose: true,
      },
      vote: null,
      status: { kind: 'open' },
    });
    expect(voted).toMatchObject({
      signals: { count: 4, yes: 3, no: 1, lead: 'yes', tooClose: false },
      vote: { choice: 'no', txHash: hash(700), epoch: 9 },
      status: { kind: 'changed', vote: 'no', lean: 'yes' },
    });
    expect(late).toMatchObject({
      signals: { count: 0, lead: null },
      status: { kind: 'open' },
    });
  },
);

test.skipIf(!url)(
  'reviews one action with its survey source and treasury effect',
  async () => {
    await expect(service.review(session, ref(2))).resolves.toMatchObject({
      action: ref(2),
      survey: {
        txHash: hash(100),
        index: 0,
        source: 'pinned',
        title: 'Survey 100',
        endEpoch: 10,
      },
      treasury: {
        withdrawalLovelace: '5000000000',
        treasuryLovelace: '1000000000000',
        treasuryEpoch: 9,
      },
    });
    await expect(service.review(session, ref(1))).resolves.toMatchObject({
      survey: null,
      treasury: null,
    });
    await expect(service.review(session, ref(4))).rejects.toMatchObject({
      status: 404,
    });
  },
);

test.skipIf(!url)(
  'a re-vote with the lean unchanged since is Voted, not Changed',
  async () => {
    votes.get(canonicalActionId(ref(3))).unshift({
      tx_hash: hash(701),
      vote: 'Abstain',
      epoch: 9,
      slot: 700,
      voted_at: '2026-12-07T10:00:00Z',
    });
    const review = await service.review(session, ref(3));
    expect(review.vote).toMatchObject({ choice: 'abstain', txHash: hash(701) });
    expect(review.status).toEqual({ kind: 'voted', vote: 'abstain' });
  },
);

test.skipIf(!url)(
  'an unreadable epoch length leaves closing times out; an unreadable withdrawal fails the review',
  async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    gateway.epochBounds.mockImplementationOnce(outage);
    const queue = await service.queue(session);
    expect(queue.actions.map((a) => a.closesAt)).toEqual([null, null, null]);
    expect(queue.actions[0].title).toBe('Fund the tooling');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Action closing times unavailable'),
    );
    warn.mockRestore();
    gateway.withdrawals.mockImplementationOnce(outage);
    await expect(service.review(session, ref(2))).rejects.toMatchObject({
      status: 503,
    });
  },
);
