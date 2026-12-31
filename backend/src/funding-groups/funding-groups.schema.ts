import { z } from 'zod';
import { directoryIdentityShape } from './directory-identity.contract';
import { proposalListSchema } from '../actions-proposals/proposal-list.contract';

const text = z.string().trim().min(1);
const slug = text.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const address = z
  .url()
  .refine(
    (value) => ['https:', 'http:'].includes(new URL(value).protocol),
    'Expected an HTTP(S) address',
  );
const date = z.iso.date();
const asset = text.regex(
  /^\/images\/funding-groups\/[a-z0-9-]+\.(png|svg|webp)$/,
);
const mark = z.enum(['verified', 'reported', 'derived', 'matched', 'unknown']);
const source = z.object({
  key: text,
  label: text,
  url: address,
  readAt: date,
  parts: z.array(text).min(1),
});
const evidence = z.object({
  path: text,
  mark,
  sources: z.array(text).min(1),
  note: text,
});
const link = z.object({ label: text, url: address });
const figure = z.object({
  metric: text,
  sourceName: text,
  url: address,
  value: z.union([text, z.number()]),
  readAt: date,
  mark,
  note: text,
});
const mechanism = z.object({
  kind: z.enum([
    'drep-poll',
    'dao-member-vote',
    'committee',
    'operating-group',
    'none-published',
    'genesis-keys',
  ]),
  title: text,
  how: text,
  passed: text,
  recordedAt: z.array(link),
});
const historicalGroupSchema = z.object({
  slug,
  name: text,
  position: z.int().nonnegative(),
  kind: z.enum(['MBO', 'DAO', 'Group']),
  kindLabel: text,
  fundingModel: z.enum(['per-proposal', 'lump-sum']),
  description: text,
  logo: z.object({
    light: asset,
    dark: asset,
    icon: asset.nullable(),
    sources: z.array(address).min(1),
    fetchedAt: date,
    permission: text,
    lightTreatment: text,
    darkTreatment: text,
  }),
  participation: link.nullable(),
  relatedOrganisation: z
    .object({ name: text, relation: text, url: address })
    .nullable(),
  filters: z.array(
    z.object({
      key: slug,
      label: text,
      values: z.array(z.object({ value: text, label: text })),
    }),
  ),
  mechanism,
  sources: z.array(source).min(1),
  evidence: z.array(evidence).min(1),
  reportedFigures: z.array(figure),
});
export const groupSchema = historicalGroupSchema.extend({
  ...directoryIdentityShape,
  fundingModel: z.enum(['per-proposal', 'lump-sum', 'not-applicable']),
  mechanism: mechanism.nullable(),
  logo: historicalGroupSchema.shape.logo.nullable(),
});
export const cycleSchema = z
  .object({
    proposalList: proposalListSchema.optional(),
    /** Absent means a budget vote; `grant` marks a committee grant round, `record` closed history without a vote. */
    round: z.enum(['vote', 'grant', 'record']).optional(),
    upstream: z
      .strictObject({
        moduleVoteSlug: slug.optional(),
        ballotId: z
          .string()
          .regex(/^[A-Za-z0-9_-]+$/)
          .optional(),
      })
      .refine((value) => value.moduleVoteSlug || value.ballotId, {
        message: 'Upstream requires at least one of moduleVoteSlug or ballotId',
      })
      .optional(),
    groupSlug: slug,
    slug,
    label: text,
    position: z.int().nonnegative(),
    state: z.enum(['not-started', 'open', 'closed', 'ongoing']),
    startDate: date,
    endDate: date,
    dateMeaning: text,
    stale: z.boolean(),
    steps: z
      .array(
        z.object({
          position: z.int().positive(),
          key: slug,
          label: text,
          where: z.enum(['on-chain', 'off-chain', 'dao-contract', 'mixed']),
          detail: z.string(),
        }),
      )
      .min(1),
    pollThreshold: z
      .object({
        percent: z.number().min(0).max(100),
        comparison: z.enum(['gt', 'gte']),
        basis: text,
      })
      .nullable(),
    mandateActionId: text.regex(/^[a-f0-9]{64}#\d+$/).nullable(),
    actions: z.array(
      z.object({
        id: text.regex(/^[a-f0-9]{64}#\d+$/),
        mark,
        source: text,
        readAt: date,
      }),
    ),
    sources: z.array(source).min(1),
    evidence: z.array(evidence).min(1),
    reportedFigures: z.array(figure),
  })
  .refine((c) => c.startDate <= c.endDate, {
    message: 'endDate must not precede startDate',
    path: ['endDate'],
  });
function validateReferences(
  data: {
    groups: (Pick<
      z.infer<typeof historicalGroupSchema>,
      'slug' | 'position' | 'sources' | 'evidence'
    > & { mechanism?: z.infer<typeof mechanism> | null })[];
    cycles: z.infer<typeof cycleSchema>[];
  },
  ctx: z.RefinementCtx,
) {
  const unique = (values: string[], label: string) => {
    if (new Set(values).size !== values.length)
      ctx.addIssue({ code: 'custom', message: `Duplicate ${label}` });
  };
  unique(
    data.groups.map((g) => g.slug),
    'group slug',
  );
  unique(
    data.groups.map((g) => String(g.position)),
    'group position',
  );
  unique(
    data.cycles.map((c) => `${c.groupSlug}/${c.slug}`),
    'cycle slug',
  );
  unique(
    data.cycles.map((c) => `${c.groupSlug}/${c.position}`),
    'cycle position',
  );
  for (const c of data.cycles) {
    const group = data.groups.find((g) => g.slug === c.groupSlug);
    if (!group)
      ctx.addIssue({
        code: 'custom',
        message: `Unknown group ${c.groupSlug}`,
      });
    else if (c.upstream && group.mechanism?.kind !== 'drep-poll')
      ctx.addIssue({
        code: 'custom',
        message: `Cycle ${c.groupSlug}/${c.slug}: upstream requires a drep-poll group`,
      });
    unique(
      c.steps.map((s) => String(s.position)),
      'step position',
    );
    unique(
      c.steps.map((s) => s.key),
      'step key',
    );
    unique(
      c.actions.map((a) => a.id),
      'action id',
    );
    if (c.mandateActionId && !c.actions.some((a) => a.id === c.mandateActionId))
      ctx.addIssue({
        code: 'custom',
        message: `Missing mandate action for ${c.slug}`,
      });
  }
  for (const c of data.cycles) {
    if (!c.proposalList) continue;
    const group = data.groups.find((g) => g.slug === c.groupSlug);
    unique(
      c.proposalList.rows.map((r) => r.id),
      'proposal row id',
    );
    for (const row of c.proposalList.rows) {
      if (row.mirWithdrawal && c.round !== 'record')
        ctx.addIssue({
          code: 'custom',
          message: `Cycle ${c.slug} lists a withdrawal that had no vote, so its round is a record`,
        });
      if (
        Boolean(row.mirWithdrawal) !==
        (group?.mechanism?.kind === 'genesis-keys')
      )
        ctx.addIssue({
          code: 'custom',
          message: `MIR withdrawals belong in, and only in, a historical record: ${row.id}`,
        });
      for (const key of row.reachedSteps)
        if (!c.steps.some((step) => step.key === key))
          ctx.addIssue({
            code: 'custom',
            message: `Unknown step ${key} for ${c.slug}`,
          });
      if (row.action && !c.actions.some((a) => a.id === row.action.id))
        ctx.addIssue({
          code: 'custom',
          message: `Unknown action ${row.action.id} for ${c.slug}`,
        });
      if (
        row.kind === 'award' &&
        !row.agreement &&
        !row.mirWithdrawal &&
        (row.action || !row.recipientAddress || !row.distributionTransaction)
      )
        ctx.addIssue({
          code: 'custom',
          message: `Award ${row.id} requires a recipient and distribution transaction, not its own action`,
        });
    }
  }
  for (const c of data.cycles)
    for (const action of c.actions) {
      if (!c.sources.some((source) => source.key === action.source))
        ctx.addIssue({
          code: 'custom',
          message: `Unknown action source ${action.source}`,
        });
    }
  for (const record of [...data.groups, ...data.cycles]) {
    const keys = new Set(record.sources.map((s) => s.key));
    for (const e of record.evidence)
      for (const key of e.sources)
        if (!keys.has(key))
          ctx.addIssue({
            code: 'custom',
            message: `Unknown evidence source ${key}`,
          });
  }
}
export const historicalCatalogueSchema = z
  .object({
    groups: z.array(historicalGroupSchema),
    cycles: z.array(cycleSchema),
  })
  .superRefine(validateReferences);
export const catalogueSchema = z
  .object({ groups: z.array(groupSchema), cycles: z.array(cycleSchema) })
  .superRefine((data, ctx) => {
    validateReferences(data, ctx);
    for (const g of data.groups) {
      const historical = g.mechanism?.kind === 'genesis-keys';
      if (historical !== (g.officialUrl === null))
        ctx.addIssue({
          code: 'custom',
          message: `Group ${g.slug} needs an official site, unless it is a historical record, which has none`,
        });
      if (historical && g.fundingModel !== 'not-applicable')
        ctx.addIssue({
          code: 'custom',
          message: `Historical record ${g.slug} funds nothing`,
        });
      if (g.fundingModel === 'not-applicable') {
        if (
          !g.fundingModelReason ||
          g.reportedFigures.length ||
          (!historical &&
            (g.mechanism !== null ||
              g.filters.length ||
              data.cycles.some((c) => c.groupSlug === g.slug)))
        )
          ctx.addIssue({
            code: 'custom',
            message: `No-process group ${g.slug} requires a reason and cannot have cycles, figures, filters or a mechanism`,
          });
      } else if (g.fundingModelReason !== null || g.mechanism === null)
        ctx.addIssue({
          code: 'custom',
          message: `Process group ${g.slug} requires a mechanism and no not-applicable reason`,
        });
      for (const relationship of g.relationships)
        if (
          relationship.groupSlug === g.slug ||
          !data.groups.some((target) => target.slug === relationship.groupSlug)
        )
          ctx.addIssue({
            code: 'custom',
            message: `Unknown or self relationship ${g.slug}/${relationship.groupSlug}`,
          });
    }
    if (
      /DEMO-/i.test(JSON.stringify(data)) ||
      data.groups.some((g) =>
        /tx[\s-]*pipe/i.test(
          JSON.stringify([g.slug, g.name, g.aliases, g.reportedFigures]),
        ),
      ) ||
      data.cycles.some((c) =>
        /tx[\s-]*pipe/i.test(
          JSON.stringify([
            c.reportedFigures,
            c.proposalList?.rows.filter((row) => row.kind !== 'proposal'),
          ]),
        ),
      )
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Design samples (DEMO- or TxPipe) cannot be published',
      });
  });
export type FundingGroup = z.infer<typeof groupSchema>;
export type FundingCycle = z.infer<typeof cycleSchema>;
export type FundingCatalogue = z.infer<typeof catalogueSchema>;
