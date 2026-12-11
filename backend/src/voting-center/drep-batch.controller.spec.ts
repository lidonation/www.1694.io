import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import type { Request } from 'express';
import { expect, test, vi } from 'vitest';
import {
  activeActions,
  assignments,
} from '../action-surveys/action-survey.store';
import {
  feeError,
  type VotingIntent,
} from '../voting-center-fees/fees.contract';
import { DrepBatchController } from './drep-batch.controller';
import type {
  BatchBuildRequest,
  BatchPlanRequest,
} from './drep-batch.contract';

vi.mock('../action-surveys/action-survey.store', () => ({
  activeActions: vi.fn(),
  assignments: vi.fn(),
}));
const ref = (n: number) => `${n.toString(16).padStart(64, '0')}#0`;
const credential = C.DRep.new_key_hash(
  C.Ed25519KeyHash.from_hex('f'.repeat(56)),
).to_bech32(false);
const survey = { txHash: 'b'.repeat(64), index: 4, source: 'linked' as const };
const req = {} as Request;
const plan: BatchPlanRequest = {
  credential,
  fee: { mode: 'sponsored' },
  votes: [1, 2, 3].map((n) => ({
    action: ref(n),
    choice: 'yes' as const,
    rationale: null,
    includeSurvey: n !== 3,
  })),
};

function setup(remaining: number | undefined = 10, perGroup = 2) {
  vi.mocked(activeActions)
    .mockReset()
    .mockResolvedValue([1, 2, 3].map((n) => ({ ref: ref(n) })) as never);
  vi.mocked(assignments)
    .mockReset()
    .mockImplementation((_, actions) =>
      Promise.resolve(
        actions.map(({ ref: action }) => ({
          drep:
            action === ref(2)
              ? null
              : {
                  ...survey,
                  question: 1,
                  options: { yes: 2, no: 1, abstain: 0 },
                },
          stakeholder: null,
        })),
      ),
    );
  const require = vi.fn().mockResolvedValue({ role: 'drep', credential });
  const measure = vi.fn((intent: VotingIntent) => {
    if ((intent.votes?.build().get_voters().len() ?? 0) === 0)
      throw new Error('no votes');
    const count = intent.votes
      .build()
      .get_governance_action_ids_by_voter(
        intent.votes.build().get_voters().get(0),
      )
      .len();
    if (count > perGroup) feeError('voting_transaction_too_large', 422);
    return { size: 400 + count * 100, maxTxSize: 16384, feeLovelace: '200000' };
  });
  const save = vi.fn().mockResolvedValue({ txHash: 'draft' });
  const prepareBuild = vi.fn().mockResolvedValue({ measure, save, remaining });
  const gateway = {} as never;
  const controller = new DrepBatchController(
    { require } as never,
    { currentEpoch: () => Promise.resolve(10) } as never,
    {
      transaction: (_: string, run: (db: unknown) => unknown) => run({}),
    } as never,
    { prepareBuild } as never,
    gateway,
  );
  return { controller, gateway, require, measure, save, prepareBuild };
}

test('plans ordered groups with the reviewed survey snapshot and the batch size margin', async () => {
  const { controller, gateway, prepareBuild } = setup();
  const { groups } = await controller.plan(plan, req);
  expect(activeActions).toHaveBeenCalledWith({}, gateway, 10);
  expect(prepareBuild).toHaveBeenCalledWith(req, 'drep', plan.fee, true);
  expect(
    groups.map((group) => group.votes.map(({ action }) => action)),
  ).toEqual([[ref(1), ref(2)], [ref(3)]]);
  expect(groups[0].votes.map((vote) => vote.survey)).toEqual([survey, null]);
  expect(groups[1].votes[0]).toEqual({
    action: ref(3),
    choice: 'yes',
    rationale: null,
    includeSurvey: false,
    survey: null,
  });
});

test('refuses a plan that needs more sponsored transactions than remain', async () => {
  const { controller } = setup(1);
  await expect(controller.plan(plan, req)).rejects.toMatchObject({
    status: 409,
    response: { code: 'sponsorship_limit_reached' },
  });
});

test('builds one reviewed group and refuses a changed survey, closed action or other DRep', async () => {
  const { controller, require, save } = setup();
  const build: BatchBuildRequest = {
    ...plan,
    votes: [
      { ...plan.votes[0], survey },
      { ...plan.votes[1], survey: null },
    ],
  };
  await expect(controller.build(build, req)).resolves.toEqual({
    txHash: 'draft',
  });
  expect(save).toHaveBeenCalledTimes(1);
  await expect(
    controller.build(
      {
        ...build,
        votes: [{ ...build.votes[0], survey: { ...survey, index: 0 } }],
      },
      req,
    ),
  ).rejects.toMatchObject({ status: 409 });
  vi.mocked(activeActions).mockResolvedValueOnce([]);
  await expect(controller.build(build, req)).rejects.toMatchObject({
    status: 404,
  });
  require.mockResolvedValueOnce({ role: 'drep', credential: 'other' });
  await expect(controller.build(build, req)).rejects.toMatchObject({
    status: 403,
  });
  expect(save).toHaveBeenCalledTimes(1);
});

test('attributes each serialized vote, rationale and survey response without duplicating transaction overhead', async () => {
  const { controller, measure } = setup(10, 5);
  measure.mockImplementation((intent: VotingIntent) => {
    const count = intent.votes
      .build()
      .get_governance_action_ids_by_voter(
        intent.votes.build().get_voters().get(0),
      )
      .len();
    return { size: 400 + count * 500, maxTxSize: 2048, feeLovelace: '200000' };
  });
  const { groups } = await controller.plan(plan, req);
  const [group] = groups;
  expect(group.maxTxSize).toBe(2048);
  expect(group.voteBytes).toHaveLength(3);
  expect(group.voteBytes.every((n: number) => n > 0)).toBe(true);
  expect(
    group.overheadBytes +
      group.voteBytes.reduce((a: number, b: number) => a + b, 0),
  ).toBe(group.size);
  expect(group.voteBytes[0]).toBeGreaterThan(group.voteBytes[2]);
});
