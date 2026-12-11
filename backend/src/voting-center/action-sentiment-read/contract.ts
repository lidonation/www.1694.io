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
