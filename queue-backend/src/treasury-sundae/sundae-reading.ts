import { z } from 'zod';

/** Everything the site takes from Sundae, in one request. */
export const SUNDAE_QUERY = `{
  indexerStatus { healthy }
  projectCounts { byInstance { instanceId total } }
  instances {
    identifier
    projects {
      identifier label description
      contract { url }
      vendor { label }
      milestones {
        identifier contractMilestoneNumber label description acceptanceCriteria requiresEvidence
        maturation { unixMilli }
        value { assetId quantity }
        status withdrawnAt { unixMilli }
        pauseReason pauseResolution resumeReason
        completions { hash date { unixMilli } description evidence { label anchorUrl hash } }
        attestations { decision reason signerKeyHash createdAt }
      }
    }
  }
}`;

/** Published text, or null for none. PostgreSQL's jsonb refuses NUL and unpaired surrogates. */
const text = z
  .string()
  .nullable()
  .transform(
    (value) =>
      value
        ?.replaceAll('\0', '')
        .replace(/\p{Surrogate}/gu, '')
        .trim() || null,
  );
const id = z.string().refine((value) => value.trim().length > 0, 'Empty ID');
const instanceId = z.string().regex(/^[0-9a-f]{56}$/);
const time = z
  .object({ unixMilli: z.string().regex(/^\d{1,15}$/) })
  .transform(({ unixMilli }) => new Date(Number(unixMilli)));

const amount = z
  .object({
    assetId: z.string().regex(/^(ada\.lovelace|[0-9a-f]{56}\.[0-9a-f]{0,64})$/),
    quantity: z.string().regex(/^\d+$/),
  })
  .transform(({ assetId, quantity }) => ({
    // The way the chain tables name an asset.
    asset: assetId === 'ada.lovelace' ? 'lovelace' : assetId.replace('.', ''),
    quantity: BigInt(quantity),
  }));

const milestone = z
  .object({
    identifier: id,
    contractMilestoneNumber: z.int().positive(),
    label: text,
    description: text,
    acceptanceCriteria: text,
    requiresEvidence: z.boolean(),
    maturation: time,
    value: z.array(amount),
    // Not `Unknown`: Sundae's own word for a milestone it cannot place.
    status: z.enum(['Paused', 'Active', 'Matured', 'Withdrawn', 'Cancelled']),
    withdrawnAt: time.nullable(),
    pauseReason: text,
    pauseResolution: text,
    resumeReason: text,
    completions: z.array(
      z
        .object({
          hash: z.string().regex(/^[0-9a-f]{64}$/),
          date: time,
          description: text,
          evidence: z.array(
            z
              .object({ label: text, anchorUrl: text, hash: text })
              .transform(({ anchorUrl, ...rest }) => ({
                ...rest,
                url: anchorUrl,
              })),
          ),
        })
        .transform(({ hash, ...rest }) => ({ txHash: hash, ...rest })),
    ),
    attestations: z.array(
      z
        .object({
          decision: z.enum(['Approved', 'Rejected']),
          reason: text,
          signerKeyHash: z.string().regex(/^[0-9a-f]{56}$/),
          createdAt: z.iso.datetime({ offset: true }),
        })
        .transform(({ createdAt, ...rest }) => ({ ...rest, date: createdAt })),
    ),
  })
  .refine(
    ({ status, withdrawnAt }) => (status === 'Withdrawn') === !!withdrawnAt,
    'Only a withdrawn milestone has a withdrawal date',
  )
  .transform(({ value, status, withdrawnAt, ...published }) => ({
    // Amounts and states stay here: the chain is the only source of those (#864).
    paid: status === 'Withdrawn' ? { at: withdrawnAt, value } : null,
    published: {
      id: published.identifier,
      number: published.contractMilestoneNumber,
      claimFrom: published.maturation,
      title: published.label,
      description: published.description,
      acceptanceCriteria: published.acceptanceCriteria,
      requiresEvidence: published.requiresEvidence,
      pauseReason: published.pauseReason,
      pauseResolution: published.pauseResolution,
      resumeReason: published.resumeReason,
      completions: published.completions,
      approvals: published.attestations,
    },
  }));

const project = z
  .object({
    identifier: id,
    label: text,
    description: text,
    contract: z.object({ url: text }).nullable(),
    vendor: z.object({ label: text }),
    milestones: z.array(milestone),
  })
  .transform((p) => ({
    projectId: p.identifier,
    title: p.label,
    description: p.description,
    vendorName: p.vendor.label,
    contractUrl: p.contract?.url ?? null,
    milestones: p.milestones,
  }));

const unique = (values: string[]) => new Set(values).size === values.length;

/**
 * One whole answer. A GraphQL error, a list shorter than Sundae's own count, a lagging
 * indexer or any unknown shape refuses all of it, so the last good reading stays.
 */
export const sundaeReadingSchema = z
  .object({
    errors: z.array(z.unknown()).max(0, 'Answered with errors').nullish(),
    data: z.object({
      indexerStatus: z.object({
        healthy: z.literal(true, "Sundae's indexer is behind the chain"),
      }),
      projectCounts: z.object({
        byInstance: z.array(z.object({ instanceId, total: z.int().min(0) })),
      }),
      instances: z
        .array(z.object({ identifier: instanceId, projects: z.array(project) }))
        .min(1)
        .refine(
          (all) => unique(all.map(({ identifier }) => identifier)),
          'Repeated instance',
        ),
    }),
  })
  .superRefine(({ data: { instances, projectCounts } }, ctx) => {
    const counts = new Map(
      projectCounts.byInstance.map((c) => [c.instanceId, c.total]),
    );
    for (const { identifier, projects } of instances) {
      if (counts.get(identifier) !== projects.length)
        ctx.addIssue({
          code: 'custom',
          message: `Incomplete list of projects in ${identifier}`,
        });
      if (!unique(projects.map(({ projectId }) => projectId)))
        ctx.addIssue({
          code: 'custom',
          message: `Repeated project in ${identifier}`,
        });
    }
    if (counts.size !== instances.length)
      ctx.addIssue({ code: 'custom', message: 'Incomplete list of instances' });
  })
  .transform(({ data }) =>
    data.instances.map(({ identifier, projects }) => ({
      instanceId: identifier,
      projects,
    })),
  );

export type SundaeInstance = z.output<typeof sundaeReadingSchema>[number];
