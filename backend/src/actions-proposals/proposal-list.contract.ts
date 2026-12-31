import { z } from 'zod';
import { awardAttributionSchema } from '../funding-groups/directory-identity.contract';
import { agreementPaid, agreementSchema } from './agreement.contract';
import { grantSchema } from './grant-record.contract';
import { memberRequestSchema } from './member-request.contract';
import {
  mirWithdrawalId,
  mirWithdrawalSchema,
} from './mir-withdrawal.contract';
import { proposalDetailInputSchema } from './proposal-detail.contract';
import {
  syncedProposalMetadata,
  syncedProposalPoll,
} from './synced-proposal.contract';

const text = z.string().min(1);
const source = z.object({ name: text, url: z.url(), readAt: z.iso.date() });
export const proposalFigureSchema = z.union([
  z.object({
    availability: z.enum(['measured', 'reported']),
    value: z.number().finite().nonnegative(),
    unit: z.literal('ADA'),
    source,
    mark: z.enum(['verified', 'reported', 'derived', 'matched']),
    note: text,
  }),
  z.object({
    availability: z.enum(['not published', 'not imported']),
    reason: text,
  }),
  // Checked against every treasury withdrawal: none pays the proposal.
  z.object({ availability: z.literal('not awarded'), reason: text }),
  // A record that no proposal, award or vote stands behind.
  z.object({ availability: z.literal('not applicable'), reason: text }),
]);
export const proposalListRowSchema = z
  .object({
    id: text,
    attribution: awardAttributionSchema.optional(),
    detail: proposalDetailInputSchema.optional(),
    kind: z.enum(['proposal', 'award', 'programme', 'grant']),
    grant: grantSchema.optional(),
    memberRequest: memberRequestSchema.optional(),
    agreement: agreementSchema.optional(),
    mirWithdrawal: mirWithdrawalSchema.optional(),
    title: text,
    vendor: z
      .object({ value: text, source, mark: text, note: text })
      .nullable(),
    requested: proposalFigureSchema,
    awarded: proposalFigureSchema,
    paid: proposalFigureSchema,
    reportedFigures: z
      .object({
        requested: proposalFigureSchema.optional(),
        awarded: proposalFigureSchema.optional(),
        paid: proposalFigureSchema.optional(),
      })
      .optional(),
    reachedSteps: z.array(text).min(1),
    statusEvidence: z.object({ mark: text, note: text }),
    action: z
      .object({
        id: text.regex(/^[a-f0-9]{64}#\d+$/),
        network: z.enum(['mainnet', 'preview']).optional(),
        type: text,
        status: text,
        drepYesShare: z.number().min(0).max(100).nullable(),
        source,
      })
      .nullable(),
    recipientAddress: text.nullable(),
    distributionDate: z.iso.date().nullable().optional(),
    recipientName: text.nullable().optional(),
    distributionTransaction: text.regex(/^[a-f0-9]{64}$/).nullable(),
    filters: z.record(z.string(), z.array(z.string())),
    poll: z
      .object({
        proposalId: z
          .string()
          .regex(/^[1-9]\d{0,14}$/)
          .optional(),
        yesShare: z.number().min(0).max(100),
        responses: z.int().nonnegative(),
      })
      .nullable(),
    upstream: syncedProposalMetadata.optional(),
    upstreamPoll: syncedProposalPoll.nullable().optional(),
    commentsCount: z.int().nonnegative().nullable().optional(),
    updatedAt: z.iso.datetime().nullable(),
  })
  .superRefine((row, ctx) => {
    if ((row.kind === 'grant') !== Boolean(row.grant))
      ctx.addIssue({
        code: 'custom',
        message: 'A grant block belongs on, and only on, a grant row',
      });
    if (row.memberRequest) {
      const paid = row.memberRequest.outcome === 'paid';
      const isZero = (figure: typeof row.paid) =>
        'value' in figure && figure.value === 0;
      const consistent = paid
        ? row.kind === 'award' && row.memberRequest.payoutPriceUsd !== null
        : row.kind === 'proposal' &&
          isZero(row.awarded) &&
          isZero(row.paid) &&
          !row.recipientAddress &&
          !row.distributionTransaction;
      if (!consistent)
        ctx.addIssue({
          code: 'custom',
          message:
            'A paid member request is an award with a payout price; an unpaid one is a proposal with zero awarded and paid, and no recipient',
        });
    }
    if (row.agreement) {
      const paid = 'value' in row.paid ? row.paid.value : null;
      const expected =
        row.agreement.currency === 'ADA' ? agreementPaid(row.agreement) : null;
      if (row.kind !== 'award' || row.memberRequest || paid !== expected)
        ctx.addIssue({
          code: 'custom',
          message:
            'An agreement belongs on an award, whose paid ada is the sum of its ada payments, or no figure when it is paid in USDM',
        });
    }
    const figures = [row.requested, row.awarded, row.paid];
    if (row.mirWithdrawal) {
      const { pot, epoch, kind } = row.mirWithdrawal;
      const [, ...named] = mirWithdrawalId.exec(row.id) ?? [];
      if (named.join() !== [pot, epoch, kind].join())
        ctx.addIssue({
          code: 'custom',
          message: 'The ID of a MIR withdrawal names its pot, epoch and kind',
        });
      if (
        row.kind !== 'award' ||
        row.vendor ||
        row.memberRequest ||
        row.agreement ||
        row.action ||
        row.poll ||
        row.upstream ||
        row.upstreamPoll ||
        row.detail ||
        row.reportedFigures ||
        row.recipientAddress ||
        row.distributionTransaction ||
        figures.some((f) => f.availability !== 'not applicable')
      )
        ctx.addIssue({
          code: 'custom',
          message:
            'A MIR withdrawal is an award without a vote, a proposer or an amount outside its own block',
        });
    } else if (figures.some((f) => f.availability === 'not applicable'))
      ctx.addIssue({
        code: 'custom',
        message: 'Only a MIR withdrawal has figures that do not apply',
      });
    if (
      row.kind === 'grant' &&
      (row.action ||
        row.distributionTransaction ||
        row.recipientAddress ||
        row.poll)
    )
      ctx.addIssue({
        code: 'custom',
        message:
          'A committee grant is paid off-chain and carries no chain or poll data',
      });
  });
export const proposalListSchema = z.object({
  readAt: z.iso.date(),
  rows: z.array(proposalListRowSchema),
  submittedNotImported: z.union([
    z.object({
      availability: z.literal('measured'),
      value: z.int().nonnegative(),
      source,
      note: text,
    }),
    z.object({ availability: z.literal('not imported'), reason: text }),
  ]),
});
export type ProposalFigure = z.infer<typeof proposalFigureSchema>;
export type ProposalListRow = z.infer<typeof proposalListRowSchema>;
