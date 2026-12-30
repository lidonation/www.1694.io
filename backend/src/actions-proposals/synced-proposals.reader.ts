import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import unfunded from '../funding-groups/data/unfunded-2025-proposals-2026-12-30.json';
import actionLinks from '../funding-groups/data/budget-action-links-2026-12-18.json';
import type { FundingCycle } from '../funding-groups/funding-groups.schema';
import {
  proposalListRowSchema,
  type ProposalListRow,
} from './proposal-list.contract';
import {
  syncedProposalId,
  syncedProposalMetadata,
  syncedProposalPoll,
  syncedProposalText,
  type BallotAnswers,
} from './synced-proposal.contract';

type Source = {
  last_success_at: Date | null;
  frozen_at: Date | null;
  module_vote_slug: string | null;
};
type StoredProposal = {
  module_proposal_id: string | null;
  ballot_proposal_id: string | null;
  read_at: Date;
  upstream_updated_at: Date | null;
  withdrawn: boolean;
  payload: unknown;
  options: unknown;
  result_state: 'live' | 'certified' | null;
  certified_at: Date | null;
};
const text = z
  .string()
  .trim()
  .nullish()
  .transform((value) => value || null);
const answerKeys: Record<string, keyof BallotAnswers> = {
  problem_statement: 'problem',
  proposal_benefit: 'benefit',
  deliverables: 'deliverables',
  resourcing: 'resourcing',
  experience: 'experience',
  maintain_and_support: 'maintenance',
};
// The text is an extra: a shape that is not known must not drop the proposal.
const ballotText = z.object({
  details: text.catch(null),
  collapsible: z
    .object({
      items: z.array(z.object({ id: z.string(), content: z.string() })),
    })
    .nullish()
    .catch(null),
  links: z
    .array(z.object({ name: z.string(), url: z.string() }))
    .nullish()
    .catch(null),
});
const upstreamDocument = z.object({
  title: z.string().trim().min(1),
  summary: text,
  rationale: text,
  commentCount: z.int().nonnegative().optional(),
  metaData: z
    .object({
      totalBudget: z.union([z.number(), z.string().regex(/^\d+$/)]).nullish(),
      proposerDetails: z.object({ name: text }).nullish(),
      strategyFramework: z
        .object({ pillars: z.array(z.string()).optional() })
        .nullish(),
      rationale: text,
    })
    .nullish(),
  data: z
    .object({ upstream: z.object({ viewUrl: z.string() }).nullish() })
    .extend(ballotText.shape)
    .nullish(),
});
const payloadSchema = z.object({
  module: upstreamDocument.optional(),
  ballot: upstreamDocument.optional(),
});
const tallies = z.array(
  z.object({
    label: z.enum(['Yes', 'No', 'Abstain']),
    count: z.int().nonnegative(),
    votingPower: z.union([z.int().nonnegative(), z.string().regex(/^\d+$/)]),
  }),
);
const optionsSchema = z.object({
  source: z.string().optional(),
  results: tallies,
  resultsByGroup: z
    .record(z.string(), z.object({ results: tallies }))
    .nullish(),
});
/** 2025 proposals checked against every treasury withdrawal and found in none of them. */
const checkedProposals = new Map(
  unfunded.proposals.map((proposal) => [proposal.upstreamId, proposal]),
);
const missing = (
  availability: 'not published' | 'not awarded',
  reason: string,
) => ({ availability, reason });
const notImported = (reason: string) => ({
  availability: 'not imported' as const,
  reason,
});
const moduleOrigin = 'https://hydra-voting.intersectmbo.org';
const ballotOrigin = 'https://intersect.ekklesia.vote';

// Only reviewed, cycle-scoped provider ID -> treasury withdrawal action ID pairs belong here.
// Each pair is proven by the action's own CIP-108 anchor, which references the proposal.
export const confirmedActions: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = Object.fromEntries(
  Object.entries(actionLinks.cycles).map(([cycle, links]) => [
    cycle,
    Object.fromEntries(
      links.map(({ upstreamId, actionId }) => [upstreamId, actionId]),
    ),
  ]),
);

function pollFrom(record: StoredProposal) {
  if (!record.options) return null;
  const options = optionsSchema.parse(record.options);
  // Grouped results can carry stake tallies; the DRep poll reads the DRep group only.
  const results = options.resultsByGroup
    ? options.resultsByGroup.drep?.results
    : options.results;
  if (!results?.length) return null;
  const power = (label: 'Yes' | 'No') =>
    BigInt(results.find((item) => item.label === label)?.votingPower ?? 0);
  const yes = power('Yes');
  const expressed = yes + power('No');
  return syncedProposalPoll.parse({
    yesShare:
      expressed === 0n ? null : Number((yes * 10000n) / expressed) / 100,
    responses: results.reduce((sum, option) => sum + option.count, 0),
    state:
      record.result_state === 'certified'
        ? 'certified'
        : options.source === 'final'
          ? 'historical-final'
          : 'live',
    certifiedAt: record.certified_at?.toISOString() ?? null,
  });
}

function project(record: StoredProposal, source: Source, cycle: FundingCycle) {
  const id = record.module_proposal_id ?? record.ballot_proposal_id;
  const { module, ballot } = payloadSchema.parse(record.payload);
  const document = module ?? ballot;
  if (!id || !document || (module && !source.module_vote_slug))
    throw new Error('Invalid synced proposal identity');
  const fallback =
    module && source.module_vote_slug
      ? `${moduleOrigin}/votes/${encodeURIComponent(source.module_vote_slug)}/${id}`
      : `${ballotOrigin}/proposals/${id}`;
  const viewUrl = ballot?.data?.upstream?.viewUrl;
  const link =
    viewUrl && viewUrl.startsWith(`${moduleOrigin}/`) ? viewUrl : fallback;
  const answers: BallotAnswers = {};
  for (const { id: key, content } of ballot?.data?.collapsible?.items ?? [])
    if (Object.hasOwn(answerKeys, key) && content.trim())
      answers[answerKeys[key]] = content;
  const detail = syncedProposalText.parse({
    viewUrl: link,
    summary:
      module?.summary ?? ballot?.summary ?? ballot?.data?.details ?? null,
    rationale:
      module?.rationale ??
      module?.metaData?.rationale ??
      ballot?.rationale ??
      null,
    withdrawn: record.withdrawn,
    ...(Object.keys(answers).length && { answers }),
    ...(ballot?.data?.links?.length && { links: ballot.data.links }),
  });
  const provenance = {
    name: module ? 'Intersect proposal module' : 'Ekklesia',
    url: detail.viewUrl,
    readAt: record.read_at.toISOString().slice(0, 10),
  };
  const amount = module?.metaData?.totalBudget;
  const checked = checkedProposals.get(id);
  let requested: ProposalListRow['requested'] = notImported(
    'No requested budget was supplied.',
  );
  if (amount != null)
    requested = {
      availability: 'reported',
      value: Number(amount),
      unit: 'ADA',
      source: provenance,
      mark: 'reported',
      note: 'Requested budget reported by Intersect.',
    };
  else if (checked && checked.requestedAda !== null)
    requested = {
      availability: 'reported',
      value: checked.requestedAda,
      unit: 'ADA',
      source: {
        name: 'GovTool',
        url: `https://gov.tools/budget-proposals-2025/${checked.govtoolId}.json`,
        readAt: unfunded.readAt,
      },
      mark: 'reported',
      note: 'Requested ada from the GovTool proposal with the same title.',
    };
  else if (checked)
    requested = missing(
      'not published',
      'GovTool has no requested amount for this proposal.',
    );
  const name = module?.metaData?.proposerDetails?.name;
  const poll = pollFrom(record);
  const reached =
    cycle.steps.find(
      ({ key }) => poll && ['drep-signalling', 'phase-3'].includes(key),
    ) ??
    cycle.steps.find(({ key }) =>
      ['public-display', 'phase-1'].includes(key),
    ) ??
    [...cycle.steps].sort((a, b) => a.position - b.position)[0];
  const row = proposalListRowSchema.parse({
    id,
    kind: 'proposal',
    title: document.title,
    vendor: name
      ? {
          value: name,
          source: provenance,
          mark: 'reported',
          note: 'Proposer name supplied by Intersect.',
        }
      : null,
    requested,
    awarded: checked
      ? missing('not awarded', 'No treasury withdrawal pays this proposal.')
      : notImported('No on-chain award is linked.'),
    paid: checked
      ? missing('not awarded', 'No treasury withdrawal pays this proposal.')
      : notImported('No on-chain payment is linked.'),
    reachedSteps: [reached?.key],
    statusEvidence: {
      mark: 'reported',
      note: 'Off-chain proposal reported by Intersect.',
    },
    action: null,
    recipientAddress: null,
    distributionTransaction: null,
    filters: { pillar: module?.metaData?.strategyFramework?.pillars ?? [] },
    poll: null,
    commentsCount: document.commentCount ?? null,
    updatedAt: record.upstream_updated_at?.toISOString() ?? null,
    upstream: syncedProposalMetadata.parse({
      moduleId: record.module_proposal_id,
      ekklesiaId: record.ballot_proposal_id,
      withdrawn: record.withdrawn,
    }),
    upstreamPoll: poll,
  });
  return { row, detail };
}

export function mergeSyncedProposals(
  stored: ProposalListRow[],
  upstream: ProposalListRow[],
  actionIds: Readonly<Record<string, string>>,
) {
  const rows = [...stored];
  for (const row of upstream) {
    const actionId = actionIds[row.id];
    const matches = actionId
      ? rows.filter((stored) => stored.action?.id === actionId)
      : [];
    if (matches.length !== 1 || matches[0].upstream) {
      rows.push(row);
      continue;
    }
    const match = matches[0];
    rows[rows.indexOf(match)] = {
      ...match,
      upstream: row.upstream,
      upstreamPoll: row.upstreamPoll,
      requested: 'value' in row.requested ? row.requested : match.requested,
      vendor: row.vendor ?? match.vendor,
      filters: { ...match.filters, ...row.filters },
      commentsCount: row.commentsCount ?? match.commentsCount,
      updatedAt: row.updatedAt ?? match.updatedAt,
    };
  }
  return rows;
}

export function upstreamFreshness(source: Source, now = Date.now()) {
  const final = !!source.frozen_at;
  return {
    basis: 'upstream-sync' as const,
    readAt: source.last_success_at?.toISOString() ?? null,
    final,
    stale:
      !final &&
      (!source.last_success_at ||
        now - source.last_success_at.getTime() > 2 * 60 * 60 * 1000),
  };
}

type Projection = {
  rows: ProposalListRow[];
  details: Map<string, z.infer<typeof syncedProposalText>>;
  skipped: number;
};

/** Projects each stored record on its own, so one bad record cannot hide the cycle. */
export function projectSyncedProposals(
  records: StoredProposal[],
  source: Source,
  cycle: FundingCycle,
  onInvalid: (id: string | null, cause: unknown) => void = () => {},
): Projection {
  const rows: ProposalListRow[] = [];
  const details = new Map<string, z.infer<typeof syncedProposalText>>();
  let skipped = 0;
  for (const record of records) {
    try {
      const { row, detail } = project(
        {
          ...record,
          read_at: new Date(record.read_at),
          upstream_updated_at: record.upstream_updated_at
            ? new Date(record.upstream_updated_at)
            : null,
          certified_at: record.certified_at
            ? new Date(record.certified_at)
            : null,
        },
        source,
        cycle,
      );
      rows.push(row);
      details.set(row.id, detail);
    } catch (cause) {
      skipped += 1;
      onInvalid(record.module_proposal_id ?? record.ballot_proposal_id, cause);
    }
  }
  return { rows, details, skipped };
}

const cacheLimit = 32;

@Injectable()
export class SyncedProposalsReader {
  private readonly logger = new Logger(SyncedProposalsReader.name);
  // A sync stamps last_success_at in the transaction that publishes its rows, so the
  // source stamps identify one snapshot per cycle.
  private readonly cache = new Map<
    string,
    { stamp: string; projection: Projection }
  >();

  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async source(group: string, cycle: string) {
    const [source] = await this.db.query<Source[]>(
      `SELECT last_success_at, frozen_at, module_vote_slug FROM budget_upstream_source
       WHERE group_slug = $1 AND cycle_slug = $2`,
      [group, cycle],
    );
    return source ?? null;
  }

  async read(group: string, cycle: FundingCycle, stored: ProposalListRow[]) {
    const source = await this.source(group, cycle.slug);
    if (!source?.last_success_at && !source?.frozen_at)
      return {
        rows: stored,
        source,
        details: new Map<string, z.infer<typeof syncedProposalText>>(),
        skipped: 0,
      };
    const projection = await this.projection(group, cycle, source);
    return {
      rows: mergeSyncedProposals(
        stored,
        projection.rows,
        confirmedActions[`${group}/${cycle.slug}`] ?? {},
      ),
      source,
      details: projection.details,
      skipped: projection.skipped,
    };
  }

  private async projection(group: string, cycle: FundingCycle, source: Source) {
    const key = `${group}/${cycle.slug}`;
    const stamp = JSON.stringify([
      source.last_success_at,
      source.frozen_at,
      source.module_vote_slug,
      cycle.steps.map((step) => [step.key, step.position]),
    ]);
    const cached = this.cache.get(key);
    if (cached?.stamp === stamp) return cached.projection;
    const records = await this.db.query<StoredProposal[]>(
      `SELECT p.module_proposal_id, p.ballot_proposal_id, p.read_at, p.upstream_updated_at,
          p.withdrawn, p.payload, r.options, r.state AS result_state, r.certified_at
        FROM budget_upstream_proposal p
        LEFT JOIN budget_upstream_result r USING (group_slug, cycle_slug, ballot_proposal_id)
        WHERE p.group_slug = $1 AND p.cycle_slug = $2
          AND p.payload->>'draft' IS DISTINCT FROM 'true'
        ORDER BY COALESCE(p.module_proposal_id, p.ballot_proposal_id)`,
      [group, cycle.slug],
    );
    const projection = projectSyncedProposals(
      records,
      source,
      cycle,
      (id, cause) =>
        this.logger.warn(
          `Skipped invalid synced proposal ${id ?? 'unknown'} in ${key}: ${
            cause instanceof Error ? cause.message : 'unknown error'
          }`,
        ),
    );
    this.cache.delete(key);
    this.cache.set(key, { stamp, projection });
    if (this.cache.size > cacheLimit) {
      const [oldest] = this.cache.keys();
      this.cache.delete(oldest);
    }
    return projection;
  }

  async memberships(id: string) {
    if (!syncedProposalId.test(id)) return [];
    return this.db.query<{ group_slug: string; slug: string }[]>(
      `SELECT DISTINCT group_slug, cycle_slug AS slug FROM budget_upstream_proposal
       WHERE (module_proposal_id = $1 OR ballot_proposal_id = $1)
         AND payload->>'draft' IS DISTINCT FROM 'true' LIMIT 2`,
      [id],
    );
  }
}
