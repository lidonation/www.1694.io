import * as C from '@emurgo/cardano-serialization-lib-nodejs';
import type { Request } from 'express';
import { expect, test, vi } from 'vitest';
import type {
  FeeChoice,
  VotingIntent,
} from '../voting-center-fees/fees.contract';
import { DrepVoteController } from './drep-vote.controller';
import { voteDraftRequest, type VoteDraftRequest } from './drep-vote.contract';
import {
  activeActions,
  assignments,
} from '../action-surveys/action-survey.store';

vi.mock('../action-surveys/action-survey.store', () => ({
  activeActions: vi.fn(),
  assignments: vi.fn(),
}));
const action = `${'a'.repeat(64)}#3`;
const credential = C.DRep.new_key_hash(
  C.Ed25519KeyHash.from_hex('f'.repeat(56)),
).to_bech32(false);
const survey = { txHash: 'b'.repeat(64), index: 4, source: 'linked' as const };
const req = {} as Request;
const input: VoteDraftRequest = {
  credential,
  choice: 'yes',
  survey,
  rationale: null,
  fee: { mode: 'sponsored' },
};

function setup() {
  vi.mocked(activeActions)
    .mockReset()
    .mockResolvedValue([{ ref: action }] as never);
  vi.mocked(assignments)
    .mockReset()
    .mockResolvedValue([
      {
        drep: {
          ...survey,
          question: 1,
          options: { yes: 2, no: 1, abstain: 0 },
        },
        stakeholder: null,
        spo: null,
        committee: null,
      },
    ]);
  const require = vi.fn().mockResolvedValue({ role: 'drep', credential });
  const sponsorship = vi
    .fn()
    .mockResolvedValue({ available: true, used: 2, limit: 10 });
  const build = vi
    .fn<
      (
        request: Request,
        intent: VotingIntent,
        fee: FeeChoice,
      ) => Promise<unknown>
    >()
    .mockResolvedValue({ txHash: 'draft' });
  const gateway = {} as never;
  const controller = new DrepVoteController(
    { require } as never,
    { currentEpoch: () => Promise.resolve(10) } as never,
    {
      transaction: (_: string, run: (db: unknown) => unknown) => run({}),
    } as never,
    { sponsorship, build } as never,
    gateway,
  );
  return { controller, require, build };
}

test('reviews the DRep assignment and builds only the reviewed survey', async () => {
  const { controller, build } = setup();
  await expect(controller.review(action, req)).resolves.toEqual({
    survey,
    sponsorship: { available: true, used: 2, limit: 10 },
  });
  await expect(controller.build(action, input, req)).resolves.toEqual({
    txHash: 'draft',
  });
  expect(build).toHaveBeenLastCalledWith(
    req,
    expect.objectContaining({
      role: 'drep',
      requireExplicitSigner: false,
    }),
    input.fee,
  );
  expect(build.mock.lastCall?.[1].metadata).toBeDefined();
  await controller.build(action, { ...input, survey: null }, req);
  expect(build.mock.lastCall?.[1].metadata).toBeUndefined();
});

test('refuses a stale survey, closed action or changed DRep before building', async () => {
  const { controller, require, build } = setup();
  await expect(
    controller.build(
      action,
      { ...input, survey: { ...survey, index: 0 } },
      req,
    ),
  ).rejects.toMatchObject({ status: 409 });
  vi.mocked(activeActions).mockResolvedValueOnce([]);
  await expect(controller.build(action, input, req)).rejects.toMatchObject({
    status: 404,
  });
  require.mockResolvedValueOnce({ role: 'drep', credential: 'other' });
  await expect(controller.build(action, input, req)).rejects.toMatchObject({
    status: 403,
  });
  expect(build).not.toHaveBeenCalled();
});

test('does not accept client-authored metadata or an arbitrary anchor URL in the request', () => {
  expect(
    voteDraftRequest.safeParse({ ...input, metadata: 'cafe' }).success,
  ).toBe(false);
  expect(
    voteDraftRequest.safeParse({
      ...input,
      rationale: { url: 'https://example.test', hash: 'c'.repeat(64) },
    }).success,
  ).toBe(false);
});

test('accepts only rationale CIDs the CIP-179 response anchor can encode', () => {
  const parse = (cid: string) =>
    voteDraftRequest.safeParse({
      ...input,
      rationale: { url: `ipfs://${cid}`, hash: 'c'.repeat(64) },
    }).success;
  expect(parse(`b${'a'.repeat(58)}`)).toBe(true);
  // The shared CIP-179 response builder refuses longer CIDs; the request must get a 400, not a 500.
  expect(parse(`b${'a'.repeat(105)}`)).toBe(false);
});
