import { z } from 'zod';
import {
  actionRef,
  surveyReference,
} from '../../action-surveys/action-surveys.contract';

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const uint = z.number().int().nonnegative();
const amount = z.string().regex(/^(0|[1-9][0-9]{0,19})$/);
const counts = z.object({ yes: uint, no: uint, abstain: uint });
const history = z.array(z.object({ epoch: uint, counts })).max(64);
const totals = z.object({
  epoch: uint,
  counts,
  delegators: uint,
  delegatedLovelace: amount,
  stakeLovelace: z.object({ yes: amount, no: amount, abstain: amount }),
  otherRespondents: uint,
});
function isConsistent(value: z.infer<typeof totals>) {
  const { yes, no, abstain } = value.counts;
  return (
    BigInt(yes) + BigInt(no) + BigInt(abstain) <= BigInt(value.delegators) &&
    Object.values(value.stakeLovelace).reduce(
      (sum, n) => sum + BigInt(n),
      0n,
    ) <= BigInt(value.delegatedLovelace)
  );
}
const network = totals.extend({ votingBodyAnswers: uint }).refine(isConsistent);
const pool = totals
  .extend({ delegatorsWithoutDrep: uint, privateNoteCount: uint })
  .refine(isConsistent)
  .refine(
    ({ privateNoteCount, counts }) =>
      BigInt(privateNoteCount) <=
      BigInt(counts.yes) + BigInt(counts.no) + BigInt(counts.abstain),
  );

// Only aggregate fields survive decoding, even if a future producer adds fields.
const identity = z.object({
  action: actionRef,
  assignmentsHash: hash,
  poolId: z.string().nullable(),
});
const panelData = identity.extend({
  state: z.literal('available'),
  network,
  networkHistory: history,
  pool: pool.nullable(),
  poolHistory: history,
});
export const sentimentCapture = z.discriminatedUnion('state', [
  identity.extend({ state: z.literal('no_survey') }),
  panelData,
]);

function hasConsistentStake(
  votes: z.infer<typeof counts> | null,
  stakeLovelace: z.infer<typeof totals.shape.stakeLovelace> | null,
) {
  return (
    votes === null ||
    stakeLovelace === null ||
    (['yes', 'no', 'abstain'] as const).every(
      (choice) => votes[choice] !== 0 || stakeLovelace[choice] === '0',
    )
  );
}

const partialNetwork = z
  .object({
    epoch: uint,
    counts: counts.nullable(),
    stakeLovelace: totals.shape.stakeLovelace.nullable(),
    delegators: uint.optional(),
    delegatedLovelace: amount.optional(),
    otherRespondents: uint.optional(),
    votingBodyAnswers: uint.optional(),
  })
  .refine((value) => hasConsistentStake(value.counts, value.stakeLovelace))
  .refine(
    (value) =>
      (value.counts === null ||
        value.delegators === undefined ||
        Object.values(value.counts).reduce((sum, n) => sum + BigInt(n), 0n) <=
          BigInt(value.delegators)) &&
      (value.stakeLovelace === null ||
        value.delegatedLovelace === undefined ||
        Object.values(value.stakeLovelace).reduce(
          (sum, n) => sum + BigInt(n),
          0n,
        ) <= BigInt(value.delegatedLovelace)),
  );
const partialCapture = identity
  .extend({
    state: z.literal('partial'),
    network: partialNetwork,
    networkHistory: history,
    pool: z.null(),
    poolHistory: z.array(z.never()).length(0),
  })
  .refine(
    ({ network, networkHistory }) =>
      Boolean(
        network.counts || network.stakeLovelace || networkHistory.length,
      ) &&
      networkHistory.every(
        (point, index) =>
          point.epoch < network.epoch &&
          (index === 0 || point.epoch > networkHistory[index - 1].epoch),
      ),
  );

// Partial aggregates are accepted only by the public, network-only reader.
export const publicSentimentCapture = z.discriminatedUnion('state', [
  identity.extend({
    state: z.literal('no_survey'),
    pool: z.null().optional(),
    poolHistory: z.array(z.never()).length(0).optional(),
    network: z.null().optional(),
    networkHistory: z.array(z.never()).length(0).optional(),
  }),
  panelData.refine(({ network }) =>
    hasConsistentStake(network.counts, network.stakeLovelace),
  ),
  partialCapture,
]);

export const surveyReferenceList = z.array(surveyReference).max(64);
export const gatewayVote = z
  .array(
    z.object({
      proposal_id: z.string(),
      voter: z.string(),
      voter_role: z.enum(['drep', 'spo', 'constitutional_committee']),
      counted: z.boolean(),
      vote: z.enum(['yes', 'no', 'abstain']),
    }),
  )
  .max(1);
