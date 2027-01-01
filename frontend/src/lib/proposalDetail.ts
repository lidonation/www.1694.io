import { entityAttributionSchema } from './entityAttribution';
import { z } from 'zod';
import { grantSchema, trackRecordSchema } from './grantRecord';
import { agreementSchema } from './agreement';
import { memberRequestSchema } from './memberRequest';
import {
  mirWithdrawalRecordSchema,
  paymentLabelRecordSchema,
} from './mirWithdrawal';
import { missingFigure } from './missingFigure';
import {
  syncedProposalId,
  syncedProposalPoll,
  syncedProposalText,
} from './syncedProposal';
import { isNumericProposalId } from './cycleProposalList';
import {
  decisionMechanismSchema,
  decisionFigureSchema,
} from './decisionMechanism';
import { proposalOnchainSchema } from './proposalOnchain';
import { mandateActionField } from './mandateAction';
import { headerDestinations } from '@/components/layout/header.types';

const text = z.string().nullish();
const amount = z.union([z.number(), z.string()]).nullish();
const relation = <T extends z.ZodType>(attributes: T) =>
  z.object({ data: z.object({ attributes }).nullish() }).nullish();
const costing = z.object({
  ada_amount: amount,
  amount_in_preferred_currency: amount,
  usd_to_ada_conversion_rate: amount,
  preferred_currency: relation(z.object({ currency_name: text })),
  cost_breakdown: text,
});
export const proposalDocumentSchema = z.object({
  id: z.union([z.number(), z.string()]).optional(),
  attributes: z.object({
    updatedAt: text,
    creator: relation(z.object({ govtool_username: text })),
    bd_proposal_detail: relation(
      z.object({
        proposal_name: text,
        proposal_description: text,
        experience: text,
        contract_type_name: relation(z.object({ contract_type_name: text })),
      }),
    ),
    bd_psapb: relation(
      z.object({
        problem_statement: text,
        proposal_benefit: text,
        type_name: relation(z.object({ type_name: text })),
        committee_name: relation(z.object({ committee_name: text })),
      }),
    ),
    bd_costing: relation(costing),
    bd_proposal_ownership: relation(z.object({ social_handles: text })),
    bd_further_information: relation(
      z.object({
        proposal_links: z
          .array(z.object({ prop_link: text, prop_link_text: text }))
          .nullish(),
      }),
    ),
  }),
});
const figure = z.union([
  z.object({
    availability: z.enum(['measured', 'reported']),
    value: z.number().finite().nonnegative(),
    unit: z.literal('ADA'),
  }),
  missingFigure,
]);
const recordSchema = z.object({
  entity: entityAttributionSchema.nullable().default(null),
  onchain: proposalOnchainSchema.optional(),
  id: z.string(),
  title: z.string().min(1),
  kind: z.string(),
  grant: grantSchema.nullable().default(null),
  memberRequest: memberRequestSchema.nullable().default(null),
  agreement: agreementSchema.nullable().default(null),
  mirWithdrawal: mirWithdrawalRecordSchema.nullable().default(null),
  paymentLabel: paymentLabelRecordSchema.optional().default(null),
  trackRecord: trackRecordSchema.nullable().default(null),
  group: z.object({
    slug: z.string(),
    name: z.string(),
    mechanism: decisionMechanismSchema.optional(),
  }),
  cycle: z.object({
    slug: z.string(),
    label: z.string(),
    state: z.enum(['not-started', 'open', 'closed', 'ongoing']),
    stale: z.boolean().optional(),
  }),
  poll: z
    .object({
      proposalId: z
        .string()
        .regex(/^[1-9]\d{0,14}$/)
        .optional(),
    })
    .nullish(),
  roundReportedFigures: z.array(decisionFigureSchema).optional(),
  requested: figure,
  awarded: figure.optional().catch(undefined),
  paid: figure.optional().catch(undefined),
  action: z
    .unknown()
    .optional()
    .transform((value) => value !== null && value !== undefined),
  mandateAction: mandateActionField.optional(),
  sources: z.array(
    z.object({ name: z.string(), url: z.string(), readAt: z.string() }),
  ),
  upstreamText: syncedProposalText.optional(),
  ekklesiaId: z.string().regex(syncedProposalId).nullish(),
  upstreamPoll: syncedProposalPoll.nullable().optional(),
  offchainText: z
    .object({
      availability: z.string(),
      value: z.object({ data: proposalDocumentSchema.nullish() }).optional(),
    })
    .optional(),
});
export const proposalRecordSchema = z.preprocess((value) => {
  if (!value || typeof value !== 'object') return value;
  const parsed = proposalOnchainSchema.safeParse(value);
  return { ...value, onchain: parsed.success ? parsed.data : undefined };
}, recordSchema);
const proposalArchiveSchema = z.object({
  network: z.literal('mainnet'),
  readOnly: z.literal(true),
  counts: z
    .object({
      yes: z.number().int().nonnegative(),
      no: z.number().int().nonnegative(),
    })
    .nullable(),
});
export const proposalDetailEnvelope = z.object({
  archive: proposalArchiveSchema.optional(),
  data: proposalDocumentSchema.nullish(),
  record: proposalRecordSchema.nullish(),
});
export type ProposalDocument = z.infer<typeof proposalDocumentSchema>;
export type ProposalRecord = z.infer<typeof proposalRecordSchema>;
export type ProposalDetail = {
  document: ProposalDocument | null;
  record: ProposalRecord | null;
  sourceFailed: boolean;
  archive?: z.infer<typeof proposalArchiveSchema>;
};
export type ProposalDetailResult =
  | { status: 'found'; value: ProposalDetail }
  | { status: 'not-found' | 'failed' };
export type ProposalSlots = Partial<
  Record<
    | 'response'
    | 'ownResponse'
    | 'decision'
    | 'mandate'
    | 'onchain'
    | 'comments'
    | 'save',
    import('react').ReactNode
  >
>;

export function detailFromEnvelope(input: unknown): ProposalDetail | null {
  const parsed = proposalDetailEnvelope.safeParse(input);
  if (!parsed.success) return null;
  const record = parsed.data.record ?? null;
  const document =
    parsed.data.data ?? record?.offchainText?.value?.data ?? null;
  if (
    !record &&
    !document?.attributes.bd_proposal_detail?.data?.attributes.proposal_name
  )
    return null;
  return {
    document,
    record,
    sourceFailed: false,
    ...(parsed.data.archive ? { archive: parsed.data.archive } : {}),
  };
}
export function proposalTitle(detail: ProposalDetail) {
  return (
    (detail.record?.onchain?.action?.availability === 'imported' &&
    detail.record.onchain.action.action.title?.trim()
      ? detail.record.onchain.action.action.title
      : undefined) ??
    detail.record?.title ??
    detail.document?.attributes.bd_proposal_detail?.data?.attributes
      .proposal_name ??
    ''
  );
}
export function publicAmount(value: unknown): number | undefined {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  if (
    typeof value === 'string' &&
    !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value.trim())
  )
    return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}
/**
 * The numeric source-document ID behind a detail, for GovTool and poll reads.
 * A document without its own ID belongs to the numeric route ID it was read
 * from; record-only or non-numeric details have none.
 */
export function proposalSourceId(
  detail: ProposalDetail | undefined,
  routeId: string,
): string | undefined {
  const document = detail?.document;
  if (!document) return undefined;
  const id = document.id === undefined ? routeId : String(document.id);
  return /^[1-9]\d{0,14}$/.test(id) ? id : undefined;
}
/**
 * Ekklesia's final or certified result for a synced budget proposal that has no 1694
 * poll of its own. Once the ballot has closed, that record decides the proposal.
 */
export function closedUpstreamPoll(
  record: ProposalDetail['record'] | undefined,
) {
  const poll = record?.upstreamPoll;
  return poll && poll.state !== 'live' && !record.poll?.proposalId
    ? poll
    : null;
}
// The app route can receive the on-chain separator still URL-escaped.
export function normalizeProposalRouteId(id: string) {
  return id.replace(/^([a-f0-9]{64})%23(\d+)$/i, '$1#$2');
}

export function canonicalProposalId(id: string) {
  return isNumericProposalId(id) ? id.replace(/^0+(?=\d)/, '') : id;
}
export function proposalPath(id: string) {
  return `${headerDestinations.offChain}/${encodeURIComponent(canonicalProposalId(id))}` as const;
}
/** Detail page of a proposal inside a specific group cycle. */
export function proposalCycleHref(id: string, group: string, cycle: string) {
  return `${proposalPath(id)}?${new URLSearchParams({ group, cycle })}`;
}

export const catalystRecordSchema = z.object({
  proposals: z.number().int().nonnegative(),
  funded_proposals: z.number().int().nonnegative(),
  completed_proposals: z.number().int().nonnegative(),
});
export type CatalystRecord = z.infer<typeof catalystRecordSchema>;
