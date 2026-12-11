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
import {
  ballotBuildRequest,
  MAX_BALLOT_VOTES,
  type BatchBuildRequest,
  type BatchPlanRequest,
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
          spo: null,
          committee: null,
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

test.each([7, 1, 0])(
  'builds every draft with a quota of %i',
  async (remaining) => {
    const { controller, measure, save, prepareBuild } = setup(remaining);
    Object.assign((controller as unknown as { fees: object }).fees, {
      sponsorship: vi.fn().mockResolvedValue({
        used: 10 - remaining,
        limit: 10,
        available: remaining > 0,
      }),
    });
    const wallet = { changeAddress: 'addr_test', utxos: ['aa'] };
    const modes: string[] = [];
    const picked: string[][] = [];
    const hashes = ['a'.repeat(64), 'b'.repeat(64)];
    prepareBuild.mockImplementation(async (_req, _role, fee) => ({
      measure: (intent: VotingIntent, options: { excluded: Set<string> }) => {
        const built = measure(intent);
        const inputIndex = options.excluded.size;
        const inputs = C.TransactionInputs.new();
        inputs.add(
          C.TransactionInput.new(
            C.TransactionHash.from_hex(hashes[inputIndex]),
            0,
          ),
        );
        const tx = C.Transaction.new(
          C.TransactionBody.new_tx_body(
            inputs,
            C.TransactionOutputs.new(),
            C.BigNum.from_str('1'),
          ),
          C.TransactionWitnessSet.new(),
        );
        return { ...built, unsignedTx: tx.to_hex(), mode: fee.mode };
      },
      save: async (draft: { unsignedTx: string; mode: string }) => {
        await save(draft);
        const tx = C.FixedTransaction.from_hex(draft.unsignedTx);
        modes.push(draft.mode);
        picked.push([tx.body().inputs().get(0).transaction_id().to_hex()]);
        return {
          ...draft,
          feeLovelace: '200000',
          txHash: tx.transaction_hash().to_hex(),
        };
      },
    }));
    const result = await controller.buildBallot(
      {
        ...plan,
        fee: { mode: 'sponsored', wallet, donationLovelace: '2000000' },
      },
      req,
    );
    expect(result.remaining).toBe(remaining);
    expect(picked).toEqual([[hashes[0]], [hashes[1]]]);
    const expectedModes: Record<number, string[]> = {
      7: ['sponsored', 'sponsored'],
      1: ['sponsored', 'self-pay'],
      0: ['self-pay', 'self-pay'],
    };
    expect(modes).toEqual(expectedModes[remaining]);
    expect(
      prepareBuild.mock.calls.map((call) => call[2].donationLovelace),
    ).toEqual(['2000000', undefined]);
  },
);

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

test.each([
  [true, 0],
  [false, undefined],
])(
  'a self-pay draft waits for its predecessor only when it spends that change (spends change: %s)',
  async (spendsChange, waitsFor) => {
    const { controller, measure, save, prepareBuild } = setup(0);
    Object.assign((controller as unknown as { fees: object }).fees, {
      sponsorship: vi
        .fn()
        .mockResolvedValue({ used: 10, limit: 10, available: false }),
    });
    const walletAddress = C.EnterpriseAddress.new(
      0,
      C.Credential.from_keyhash(C.Ed25519KeyHash.from_hex('e'.repeat(56))),
    ).to_address();
    const walletInput = `${'a'.repeat(64)}#0`;
    const transaction = (input: C.TransactionInput) => {
      const inputs = C.TransactionInputs.new();
      inputs.add(input);
      const outputs = C.TransactionOutputs.new();
      outputs.add(
        C.TransactionOutput.new(
          walletAddress,
          C.Value.new(C.BigNum.from_str('5000000')),
        ),
      );
      return C.Transaction.new(
        C.TransactionBody.new_tx_body(inputs, outputs, C.BigNum.from_str('1')),
        C.TransactionWitnessSet.new(),
      ).to_hex();
    };
    const spentByChange: (string | undefined)[] = [];
    prepareBuild.mockResolvedValue({
      walletAddress,
      measure: (
        intent: VotingIntent,
        options: {
          excluded: Set<string>;
          change?: C.TransactionUnspentOutput;
        },
      ) => {
        const built = measure(intent);
        if (!options.excluded.has(walletInput))
          return {
            ...built,
            unsignedTx: transaction(
              C.TransactionInput.new(
                C.TransactionHash.from_hex('a'.repeat(64)),
                0,
              ),
            ),
          };
        if (!options.change) feeError('wallet_funding_insufficient', 422);
        return {
          ...built,
          unsignedTx: transaction(
            spendsChange
              ? options.change.input()
              : C.TransactionInput.new(
                  C.TransactionHash.from_hex('c'.repeat(64)),
                  0,
                ),
          ),
        };
      },
      save: async (
        draft: { unsignedTx: string },
        change?: C.TransactionUnspentOutput,
      ) => {
        await save(draft);
        spentByChange.push(change?.input().transaction_id().to_hex());
        return {
          mode: 'self-pay',
          unsignedTx: draft.unsignedTx,
          feeLovelace: '200000',
          txHash: C.FixedTransaction.from_hex(draft.unsignedTx)
            .transaction_hash()
            .to_hex(),
        };
      },
    });
    const { groups } = await controller.buildBallot(
      {
        ...plan,
        fee: {
          mode: 'self-pay',
          wallet: { changeAddress: 'addr_test', utxos: ['aa'] },
        },
      },
      req,
    );
    expect(groups.map((group) => group.waitsFor)).toEqual([
      undefined,
      waitsFor,
    ]);
    expect(spentByChange).toEqual([
      undefined,
      spendsChange ? groups[0].draft.txHash : undefined,
    ]);
  },
);

test('a ballot build accepts at most MAX_BALLOT_VOTES votes', () => {
  const votes = Array.from({ length: MAX_BALLOT_VOTES + 1 }, (_, n) => ({
    ...plan.votes[0],
    action: ref(n + 1),
  }));
  expect(
    ballotBuildRequest.safeParse({ ...plan, votes: votes.slice(1) }).success,
  ).toBe(true);
  expect(ballotBuildRequest.safeParse({ ...plan, votes }).success).toBe(false);
});
