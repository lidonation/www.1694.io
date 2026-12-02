import { z } from 'zod';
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
  ]),
  title: text,
  how: text,
  passed: text,
  recordedAt: z.array(link),
});
export const groupSchema = z.object({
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
export const cycleSchema = z
  .object({
    proposalList: proposalListSchema.optional(),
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
export const catalogueSchema = z
  .object({ groups: z.array(groupSchema), cycles: z.array(cycleSchema) })
  .superRefine((data, ctx) => {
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
      if (!data.groups.some((g) => g.slug === c.groupSlug))
        ctx.addIssue({
          code: 'custom',
          message: `Unknown group ${c.groupSlug}`,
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
      if (
        c.mandateActionId &&
        !c.actions.some((a) => a.id === c.mandateActionId)
      )
        ctx.addIssue({
          code: 'custom',
          message: `Missing mandate action for ${c.slug}`,
        });
    }
    for (const c of data.cycles) {
      if (!c.proposalList) continue;
      unique(
        c.proposalList.rows.map((r) => r.id),
        'proposal row id',
      );
      for (const row of c.proposalList.rows) {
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
  });
export type FundingGroup = z.infer<typeof groupSchema>;
export type FundingCycle = z.infer<typeof cycleSchema>;
export type FundingCatalogue = z.infer<typeof catalogueSchema>;
