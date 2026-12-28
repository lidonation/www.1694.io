import { z } from 'zod';
import { governanceTally } from '@/services/governanceTally.schema';

const readDate = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);
const adaNumber = z
  .number()
  .finite()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER);
export const proposalSource = z.object({
  name: z.string(),
  url: z.string(),
  readAt: readDate,
});
const missing = z.object({
  availability: z.enum(['not published', 'not imported']),
  reason: z.string(),
});
export const proposalFigure = z.union([
  z.object({
    availability: z.enum(['measured', 'reported']),
    value: adaNumber,
    unit: z.literal('ADA'),
    source: proposalSource.optional(),
    note: z.string().optional(),
  }),
  missing,
]);
const point = z.object({
  epoch: z.number().int().nonnegative().nullish(),
  date: z.string().nullish(),
});
const lovelace = z.string().regex(/^\d+$/);
export const proposalAction = z.object({
  id: z.string(),
  txHash: z.string().regex(/^[a-f0-9]{64}$/),
  certIndex: z.number().int().min(0).max(65535),
  governanceType: z.string(),
  status: z.string(),
  title: z.string().nullish(),
  depositLovelace: lovelace.nullish(),
  metadata: z.object({ url: z.string(), hash: z.string() }).nullish(),
  withdrawals: z
    .array(
      z.object({
        address: z.string(),
        amountLovelace: lovelace,
        isScript: z.boolean(),
      }),
    )
    .optional(),
  withdrawalsAvailability: z.enum(['measured', 'not imported']).optional(),
  lifecycle: z
    .object({
      submission: point,
      ratification: point.optional(),
      enactment: point.optional(),
    })
    .optional(),
  ...governanceTally.partial().shape,
});
const actionField = z.unknown().transform((value) => {
  if (value === null || value === undefined) return null;
  const candidate =
    typeof value === 'object' &&
    'availability' in value &&
    value.availability === 'imported' &&
    'action' in value
      ? value.action
      : value;
  const parsed = proposalAction.safeParse(candidate);
  if (parsed.success)
    return { availability: 'imported' as const, action: parsed.data };
  // `unavailable`: the gateway could not read the action just now; keep its id.
  const unavailable = missing
    .extend({
      availability: z.enum(['not published', 'not imported', 'unavailable']),
      id: z.string(),
    })
    .safeParse(value);
  return unavailable.success
    ? unavailable.data
    : { availability: 'not imported' as const, reason: '', id: '' };
});
export const distributionParts = [
  'paid',
  'scheduled',
  'paused',
  'cancelled',
] as const;
const parts = z.object({
  paid: adaNumber,
  scheduled: adaNumber,
  paused: adaNumber,
  cancelled: adaNumber,
});
const reportedFigureRow = z.object({
  metric: z.string(),
  sourceName: z.string(),
  url: z.string(),
  value: z.union([z.string(), adaNumber]),
  readAt: readDate,
  note: z.string(),
});
const contract = z.object({
  id: z.string(),
  currency: z.string(),
  source: proposalSource,
  projectUrl: z.string().optional().catch(undefined),
  link: z.enum(['matched', 'stated']),
  note: z.string(),
  milestones: z
    .array(
      z.object({
        // The project's own label, which two of its milestones can share.
        id: z.string(),
        position: z.number().int().positive(),
        asset: z.string(),
        amount: z.string().regex(/^\d+(?:\.\d+)?$/),
        state: z.enum([...distributionParts, 'replaced']),
      }),
    )
    .optional(),
});
// Each subsection falls back on its own, so one malformed part is shown as
// unavailable without discarding the valid identity and figures beside it.
export const proposalOnchainSchema = z.object({
  action: actionField,
  steps: z
    .array(
      z.object({
        key: z.string(),
        position: z.number().int().positive(),
        label: z.string(),
        where: z.enum(['on-chain', 'off-chain', 'dao-contract', 'mixed']),
        detail: z.string(),
        state: z.enum(['reached', 'at this step', 'not reached']),
      }),
    )
    .optional()
    .catch(undefined),
  vendor: z.object({ value: z.string() }).nullish().catch(undefined),
  administrator: z.string().nullish().catch(undefined),
  awarded: proposalFigure.optional().catch(undefined),
  paid: proposalFigure.optional().catch(undefined),
  recipientAddress: z.string().nullish().catch(undefined),
  distributionTransaction: z.string().nullish().catch(undefined),
  lumpSumAction: actionField.optional().catch(undefined),
  distribution: z
    .object({
      mode: z.enum(['ada', 'milestones', 'unavailable']),
      availability: z.string(),
      contracts: z.array(contract),
      matched: z.boolean(),
      parts: parts.nullish(),
      completed: z.number().int().nonnegative().nullish(),
      total: z.number().int().nonnegative().nullish(),
      noMatchedContract: proposalFigure,
    })
    .optional()
    .catch(undefined),
  returned: z
    .union([
      missing,
      proposalFigure.and(z.object({ scanned: z.string() })),
      z.object({
        availability: z.literal('not attributable'),
        reason: z.string(),
        scope: z.enum(['cycle', 'group']),
        figure: proposalFigure.and(z.object({ scanned: z.string() })),
      }),
    ])
    .optional()
    .catch(undefined),
  reportedFigures: z
    .object({
      awarded: proposalFigure.optional().catch(undefined),
      paid: proposalFigure.optional().catch(undefined),
    })
    .nullish()
    .catch(undefined),
  roundReportedFigures: z.array(reportedFigureRow).optional().catch(undefined),
  overallReportedFigures: z
    .array(reportedFigureRow)
    .optional()
    .catch(undefined),
});
export type ProposalOnchain = z.infer<typeof proposalOnchainSchema>;
export type ProposalContract = z.infer<typeof contract>;
export type ProposalFigure = z.infer<typeof proposalFigure>;
export const onchainSections = [
  'fundingSteps',
  'onchainIdentity',
  'governanceOutcome',
  'awardedDistributed',
  'returnedTreasury',
] as const;
/** An agreement lists its own payments, so its page adds only the steps and the return. */
export const proposalOnchainSections = (record: {
  agreement?: unknown;
}): readonly (typeof onchainSections)[number][] =>
  record.agreement ? ['fundingSteps', 'returnedTreasury'] : onchainSections;
export const isOnchainProposal = (
  record: { action?: boolean; kind: string } | null | undefined,
) =>
  Boolean(
    record &&
    (record.action || record.kind === 'award' || record.kind === 'programme'),
  );

export function adaLovelace(value: number): string {
  const [whole, fraction = ''] = value.toFixed(6).split('.');
  return (
    BigInt(whole) * BigInt(1000000) +
    BigInt(fraction.padEnd(6, '0'))
  ).toString();
}
