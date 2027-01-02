import { z } from 'zod';
import { grantSchema, trackRecordSchema } from './grantRecord';
import { agreementSchema } from '@/lib/agreement';
import { entityAttributionSchema } from './entityAttribution';
import { memberRequestSchema } from '@/lib/memberRequest';
import { mirWithdrawalSchema, paymentLabelSchema } from './mirWithdrawal';
import { missingFigure } from './missingFigure';
import {
  syncedProposalId,
  syncedProposalMetadata,
  syncedProposalPoll,
} from './syncedProposal';

// One runtime contract for the public list: the server seed validates with it and
// the browser types derive from it, so the two cannot drift apart.
const source = z.object({ name: z.string(), url: z.url(), readAt: z.string() });
const figure = z.union([
  z.object({
    availability: z.enum(['measured', 'reported']),
    value: z.number(),
    unit: z.literal('ADA'),
    source,
    mark: z.string(),
    note: z.string(),
  }),
  missingFigure,
]);
/** Discussion-provider proposal IDs are positive integers; chain and award IDs are not. */
export const numericProposalId = /^\d+$/;
/** An explicitly imported GovTool poll identity (never inferred from a chain ID). */
export const pollProviderId = /^[1-9]\d{0,14}$/;
export const isNumericProposalId = (id: unknown): id is string =>
  typeof id === 'string' &&
  numericProposalId.test(id) &&
  !syncedProposalId.test(id);
export const cardMechanisms = [
  'drep-poll',
  'dao-member-vote',
  'committee',
  'operating-group',
  'none-published',
  'genesis-keys',
] as const;
const cardContext = z.object({
  groupName: z.string(),
  cycleLabel: z.string().nullable(),
  cycleState: z.enum(['not-started', 'open', 'closed', 'ongoing']).nullable(),
  mechanism: z.enum(cardMechanisms),
  hasAwardReports: z.boolean(),
  programmeRecord: z
    .object({
      label: z.string(),
      url: z
        .url()
        .refine((value) =>
          ['https:', 'http:'].includes(new URL(value).protocol),
        ),
    })
    .nullable(),
});
export type ProposalCardContext = z.infer<typeof cardContext>;
export type CardPoll = {
  state: 'live' | 'final' | 'pending' | 'unavailable';
  yesShare: string | null;
  noShare: string | null;
  responses: number;
  ownResponse?: 'yes' | 'no' | null;
};
export const cycleProposalListSchema = z.object({
  group: z.string(),
  /** Several cycles are comma-separated, as in the address. */
  cycle: z.string().nullable(),
  cycles: z
    .array(
      cardContext.pick({ hasAwardReports: true }).extend({
        slug: z.string(),
        label: z.string(),
        state: cardContext.shape.cycleState.unwrap(),
      }),
    )
    .optional(),
  groupName: z.string(),
  cycleLabel: z.string().nullable(),
  cardContext: cardContext.optional(),
  data: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(['proposal', 'award', 'programme', 'grant']),
      grant: grantSchema.nullable().optional(),
      memberRequest: memberRequestSchema.nullable().optional(),
      agreement: agreementSchema.nullable().optional(),
      mirWithdrawal: mirWithdrawalSchema.optional(),
      paymentLabel: paymentLabelSchema.optional(),
      trackRecord: trackRecordSchema.optional(),
      title: z.string(),
      group: z.string(),
      cycle: z.string(),
      vendor: z
        .object({
          value: z.string(),
          source,
          mark: z.string(),
          note: z.string(),
        })
        .nullable(),
      /** The entity behind the vendor; anything malformed leaves the plain name. */
      entity: entityAttributionSchema.nullish().catch(null),
      requested: figure,
      awarded: figure,
      paid: figure,
      status: z.object({
        key: z.string(),
        label: z.string(),
        mark: z.string(),
        note: z.string(),
      }),
      action: z
        .object({
          id: z.string(),
          type: z.string(),
          status: z.string(),
          shortId: z.string(),
          network: z.enum(['mainnet', 'preview']).optional(),
          drepYesShare: z.number().nullable(),
        })
        .nullable(),
      recipientAddress: z.string().nullable(),
      distributionTransaction: z.string().nullable(),
      upstream: syncedProposalMetadata.optional(),
      upstreamPoll: syncedProposalPoll.nullable().optional(),
      distributionDate: z.iso.date().nullable().optional(),
      recipientName: z.string().nullable().optional(),
      reportedFigures: z
        .object({
          requested: figure.optional(),
          awarded: figure.optional(),
          paid: figure.optional(),
        })
        .optional(),
      poll: z
        .object({
          proposalId: z.string().regex(pollProviderId).optional(),
          yesShare: z.number().min(0).max(100),
          responses: z.number().int().nonnegative(),
        })
        .nullable()
        .optional(),
    }),
  ),
  total: z.number(),
  last_page: z.number(),
  current_page: z.number(),
  corrections: z.object({
    group: z.string().optional(),
    cycle: z.string().optional(),
  }),
  droppedFilters: z.array(z.string()),
  cycleTotals: z.object({
    onchain: z.number(),
    offchainOnly: z.number().optional(),
    submittedNotImported: z.object({
      availability: z.string(),
      value: z.number().optional(),
      reason: z.string().optional(),
    }),
  }),
  readAt: z.string().nullable(),
  recordState: z.enum(['imported', 'no-cycle']),
});

export type ProposalFigure = z.infer<typeof figure>;
export type CycleProposalList = z.infer<typeof cycleProposalListSchema>;
export type CycleProposal = CycleProposalList['data'][number];
