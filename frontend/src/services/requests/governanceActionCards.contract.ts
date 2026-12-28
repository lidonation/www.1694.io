import { entityAttributionSchema } from '@/lib/entityAttribution';
import { z } from 'zod';

const amount = z.number().finite().nonnegative();
const lovelace = z.string().regex(/^\d+$/);
const source = z.object({
  name: z.string(),
  url: z.string(),
  readAt: z.iso.date(),
});
const unavailable = z.object({
  availability: z.enum(['not published', 'not imported']),
  reason: z.string(),
});
const numeric = z.object({
  availability: z.enum(['measured', 'reported']),
  value: amount,
  unit: z.literal('ADA'),
  source,
  mark: z.enum(['verified', 'reported', 'derived', 'matched']),
  note: z.string(),
});
export const actionFigure = z.union([
  numeric,
  unavailable,
  z.object({
    availability: z.literal('not attributable'),
    reason: z.string(),
    scope: z.enum(['cycle', 'group']),
    figure: numeric.extend({ scanned: z.string() }),
  }),
]);
const parts = z.object({
  paid: amount,
  scheduled: amount,
  paused: amount,
  cancelled: amount,
});
const contract = z.object({
  id: z.string(),
  currency: z.string(),
  source,
  link: z.enum(['matched', 'stated']),
  note: z.string(),
  parts: parts.optional(),
  milestones: z
    .array(
      z.object({
        id: z.string(),
        amount: z.string(),
        state: z.enum(['paid', 'scheduled', 'paused', 'cancelled', 'replaced']),
      }),
    )
    .optional(),
});
const progress = z.object({
  contracts: z.array(contract),
  matched: z.boolean(),
  availability: z.enum(['measured', 'not imported']),
});
const proposal = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.enum(['proposal', 'award', 'programme']),
  awarded: actionFigure,
});
const cycle = z.object({
  group: z.object({
    slug: z.string(),
    name: z.string(),
    fundingModel: z.enum(['per-proposal', 'lump-sum']),
    logo: z.object({
      light: z.string(),
      dark: z.string(),
      // The catalogue has no icon for some groups (Intersect); the wordmark is shown instead.
      icon: z.string().nullable(),
    }),
  }),
  cycle: z.object({ slug: z.string(), label: z.string() }),
});
export const actionCards = z.object({
  treasury: z
    .object({
      withdrawals: z.array(
        z.object({
          address: z.string(),
          amountLovelace: lovelace,
          isScript: z.boolean(),
        }),
      ),
      withdrawalsAvailability: z.enum(['measured', 'not published']),
      awarded: z.union([
        z.object({
          availability: z.literal('measured'),
          amountLovelace: lovelace,
        }),
        unavailable,
      ]),
      distributed: actionFigure.nullable(),
      returned: actionFigure.nullable(),
      distribution: z
        .union([
          progress.extend({ mode: z.literal('ada'), parts: parts.nullable() }),
          progress.extend({
            mode: z.literal('milestones'),
            completed: z.number().int().nonnegative().nullable(),
            total: z.number().int().nonnegative().nullable(),
          }),
          progress.extend({
            mode: z.literal('unavailable'),
            reason: z.string(),
          }),
        ])
        .and(z.object({ noMatchedContract: actionFigure }))
        .nullable(),
      // Optional so a page served by an older API still renders.
      tracking: z
        .object({
          state: z.enum(['project', 'contract', 'wallet', 'unmatched']),
          matches: z.array(
            z.object({
              instanceId: z.string().nullable(),
              projectId: z.string().nullable(),
              vendor: z
                .object({ slug: z.string(), name: z.string() })
                .nullable(),
            }),
          ),
        })
        .nullable()
        .optional(),
      netChangeLimit: z
        .object({
          amountLovelace: lovelace,
          firstEpoch: z.number().int().nonnegative(),
          lastEpoch: z.number().int().nonnegative(),
          url: z.string(),
          sharePercent: z.number().nonnegative().finite(),
        })
        .nullable()
        .optional(),
    })
    .nullable(),
  origin: z.object({
    kind: z.enum(['linked', 'none']),
    proposals: z.array(
      cycle.extend(proposal.shape).extend({
        decision: z.object({
          mechanism: z.object({
            kind: z.enum([
              'drep-poll',
              'dao-member-vote',
              'committee',
              'operating-group',
              'none-published',
            ]),
            title: z.string(),
            how: z.string(),
            passed: z.string(),
            recordedAt: z.array(
              z.object({ label: z.string(), url: z.string() }).passthrough(),
            ),
          }),
          finalTally: z
            .object({
              yesSharePercent: z.string().nullable(),
              noSharePercent: z.string().nullable(),
              capturedAt: z.iso.datetime(),
            })
            .nullable(),
          reportedPoll: z
            .object({
              proposalId: z.string().optional(),
              yesShare: z.number(),
              responses: z.number(),
            })
            .nullable(),
        }),
      }),
    ),
    mandates: z.array(
      cycle.extend({
        fundedProposalCount: z.number().int().nonnegative().nullable(),
        fundedProposals: z.array(proposal),
      }),
    ),
  }),
  anchor: z.object({
    url: z.string().nullable(),
    hash: z.string().nullable(),
    state: z.enum(['match', 'mismatch', 'unreachable']).nullable(),
    abstract: z.string().nullable(),
    motivation: z.string().nullable().default(null),
    rationale: z.string().nullable().default(null),
  }),
  identity: z.object({
    txHash: z.string().regex(/^[a-fA-F0-9]{64}$/),
    certIndex: z.number().int().nonnegative(),
    depositLovelace: lovelace.nullable(),
    depositState: z.enum(['held', 'released', 'unknown']),
    depositReturnAddress: z.string().nullable(),
    entity: entityAttributionSchema.nullable(),
  }),
});
export type ActionFigure = z.infer<typeof actionFigure>;
export type ActionCards = z.infer<typeof actionCards>;
