import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { readRowsWithChainFigures } from '../treasury-contracts/treasury-figures.service';
import { defaultCycleOf } from './grant-rounds';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import {
  cycleSchema,
  groupSchema,
  type FundingGroup,
} from './funding-groups.schema';
import { proposalListRowSchema } from '../actions-proposals/proposal-list.contract';
import { reasonOf } from './cycle-summary.service';
import { cyclePollThreshold } from '../governance/thresholds';
import type {
  GroupDetail,
  GroupDetailCycle,
  GroupIdentity,
  GroupProcess,
  OwnWorkRecord,
} from './group-detail.contract';

type EntityReference = { id: string; slug: string };
// Public site routes the detail page hands off to.
const ENTITY_PROFILE_PATH = '/cardano-treasury-funded-entities';
const PROPOSALS_PATH = '/cardano-governance-proposals';
const recordCountSchema = z.object({
  hasRecords: z.boolean().optional(),
  proposalList: z.object({ rows: z.array(z.unknown()) }).optional(),
});

// Dates are editorial evidence, not a calendar-based state machine. An unknown
// source cannot turn an imported research record into a selectable cycle.
export function publishedDetailCycle(input: unknown): GroupDetailCycle | null {
  const parsed = cycleSchema.safeParse(
    input && typeof input === 'object'
      ? { ...input, proposalList: undefined }
      : input,
  );
  const records = recordCountSchema.safeParse(input);
  if (!parsed.success) return null;
  const c = parsed.data;
  const dateEvidence = c.evidence.find((e) => e.path === 'dates');
  if (
    !dateEvidence ||
    dateEvidence.mark === 'unknown' ||
    !dateEvidence.sources.every((key) => c.sources.some((s) => s.key === key))
  )
    return null;
  return {
    slug: c.slug,
    label: c.label,
    position: c.position,
    round: c.round ?? 'vote',
    state: c.state,
    stale: c.stale,
    pollThreshold: cyclePollThreshold(c.groupSlug, c.slug, c.pollThreshold),
    startDate: c.startDate,
    endDate: c.endDate,
    dateMeaning: c.dateMeaning,
    steps: [...c.steps].sort((a, b) => a.position - b.position),
    sources: c.sources,
    evidence: c.evidence,
    hasRecords:
      c.actions.length > 0 ||
      (records.success &&
        (records.data.hasRecords ||
          (records.data.proposalList?.rows.length ?? 0) > 0)),
  };
}

@Injectable()
export class GroupDetailService {
  private readonly logger = new Logger(GroupDetailService.name);
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async read(slug: string, requestedCycle?: unknown): Promise<GroupDetail> {
    const [stored] = await this.db.query<
      Array<{ slug: string; position: number; record: unknown }>
    >('SELECT slug,position,record FROM funding_groups WHERE slug=$1', [slug]);
    if (!stored)
      throw new NotFoundException({
        code: 'unknown_group',
        group: slug,
        message: `Unknown group: ${slug}`,
      });
    const parsed = groupSchema.safeParse({
      ...(stored.record as object),
      slug: stored.slug,
      position: stored.position,
    });
    if (!parsed.success)
      throw new ServiceUnavailableException({
        code: 'group_read_failed',
        message: 'The group identity could not be read.',
      });
    const group = parsed.data;
    // Pairings are curated in the public entity registry, never inferred from names.
    const entities = await this.db.query<EntityReference[]>(
      `SELECT e.id,e.slug FROM entity_groups eg JOIN entities e ON e.id=eg.entity_id WHERE eg.group_slug=$1 ORDER BY e.id`,
      [slug],
    );
    if (entities.length > 1)
      throw new ServiceUnavailableException({
        code: 'group_identity_ambiguous',
        message: 'The entity pairing could not be resolved.',
      });
    const entity = entities.length === 1 ? entities[0] : null;
    const identity: GroupIdentity = {
      slug: group.slug,
      name: group.name,
      kind: group.kind,
      kindLabel: group.kindLabel,
      identitySource: group.identitySource,
      ...(entity
        ? {
            variant: 'entity-linked' as const,
            entity: {
              ...entity,
              href: `${ENTITY_PROFILE_PATH}/${entity.slug}`,
            },
          }
        : {
            variant: 'standalone' as const,
            logo: group.logo,
            description: group.description,
            officialSite: group.officialUrl
              ? {
                  url: group.officialUrl,
                  host: new URL(group.officialUrl).host,
                }
              : null,
          }),
    };
    const [process, ownWork] = await Promise.all([
      this.process(group, requestedCycle),
      this.ownWork(group, entity),
    ]);
    const selected = 'selectedCycle' in process ? process.selectedCycle : null;
    return {
      identity,
      fundingRoles: group.fundingRoles,
      relationships: group.relationships,
      reportedFigures: group.reportedFigures.filter(
        ({ mark }) => mark === 'reported',
      ),
      correction: {
        corrected:
          requestedCycle !== undefined &&
          requestedCycle !== selected &&
          process.status !== 'read-failed',
        // Structured query input is corrected but never echoed back.
        requestedCycle:
          typeof requestedCycle === 'string' ? requestedCycle : null,
        cycle: selected,
      },
      process,
      ownWork,
      provenance: {
        sources: group.sources,
        evidence: group.evidence,
        coverage: [
          'Curated directory, not a complete inventory or endorsement. Source read dates are historical, not a claim of currentness.',
          'Relationships do not transfer cycles, money or permissions. Figures and mandate are read separately.',
          ownWork.coverage,
        ],
      },
    };
  }

  private async process(
    group: FundingGroup,
    requested: unknown,
  ): Promise<GroupProcess> {
    // A record of past payments has no funding model, but it has cycles to show.
    if (group.fundingModel === 'not-applicable' && !group.mechanism)
      return { status: 'no-process', reason: group.fundingModelReason };
    try {
      const rows = await this.db.query<Array<{ cycle: unknown }>>(
        `
        SELECT (c.record - 'proposalList') || jsonb_build_object('groupSlug',c.group_slug,'slug',c.slug,'position',c.position,
          'startDate',c.start_date::text,'endDate',c.end_date::text,
          'hasRecords',CASE WHEN jsonb_typeof(c.record->'proposalList'->'rows')='array' THEN jsonb_array_length(c.record->'proposalList'->'rows')>0 ELSE false END) || jsonb_build_object(
          'actions',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',a.action_id,'mark',a.mark,'source',a.source,'readAt',a.read_at::text))
            FROM funding_cycle_actions a WHERE a.group_slug=c.group_slug AND a.cycle_slug=c.slug),'[]'::jsonb)) AS cycle
        FROM funding_cycles c WHERE c.group_slug=$1 ORDER BY c.position DESC`,
        [group.slug],
      );
      const cycles = rows
        .map((r) => publishedDetailCycle(r.cycle))
        .filter((c): c is GroupDetailCycle => c !== null);
      // Rows come newest first; defaultCycleOf expects position order.
      const defaultCycle = defaultCycleOf([...cycles].reverse());
      const selectedCycle =
        typeof requested === 'string' &&
        cycles.some((c) => c.slug === requested)
          ? requested
          : defaultCycle;
      const params = new URLSearchParams({ group: group.slug });
      if (selectedCycle) params.set('cycle', selectedCycle);
      return {
        status: selectedCycle ? 'published' : 'dates-unconfirmed',
        fundingModel: group.fundingModel,
        mechanism: group.mechanism,
        cycles,
        defaultCycle,
        selectedCycle,
        budgetRecords: `${PROPOSALS_PATH}?${params}`,
        participation: group.participation,
      };
    } catch (error) {
      this.logger.warn(
        `Funding process read failed for ${group.slug}: ${reasonOf(error)}`,
      );
      return {
        status: 'read-failed',
        message: 'The funding process could not be read.',
        retryable: true,
      };
    }
  }

  private async ownWork(
    group: FundingGroup,
    entity: EntityReference | null,
  ): Promise<GroupDetail['ownWork']> {
    if (group.fundingRoles.recipient.status === 'none')
      return {
        status: 'not-applicable',
        records: [],
        coverage:
          'This entry has an explicitly sourced no-recipient role; no own-work funding is asserted.',
      };
    try {
      const rows = await this.db.query<Array<{ row: unknown }>>(
        `
        SELECT row FROM funding_cycles c JOIN funding_groups g ON g.slug=c.group_slug,
          LATERAL jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) row
        WHERE row->'attribution'->'recipient'->>'status'='known'
          AND row->'attribution'->'recipient'->>'id'=ANY($1::text[])
        ORDER BY g.position,c.position DESC,row->>'id'`,
        [[group.slug, ...(entity ? [entity.id] : [])]],
      );
      const records = new Map<string, OwnWorkRecord>();
      const read = await readRowsWithChainFigures(
        this.db,
        rows.map(({ row }) => proposalListRowSchema.parse(row)),
      );
      for (const row of read) {
        const sources = [
          ...Object.values(row.attribution ?? {}).flatMap((f) =>
            'source' in f ? [f.source] : [],
          ),
          ...[row.requested, row.awarded, row.paid].flatMap((f) =>
            'source' in f ? [f.source] : [],
          ),
          ...(row.detail?.sources ?? []),
        ];
        const evidence = sources
          .filter(
            (s, i) =>
              sources.findIndex(
                (t) => t.url === s.url && t.readAt === s.readAt,
              ) === i,
          )
          .map((s) => ({ url: s.url, readAt: s.readAt }));
        if (!records.has(row.id))
          records.set(row.id, {
            id: row.id,
            kind: row.kind,
            title: row.title,
            requested: row.requested,
            awarded: row.awarded,
            paid: row.paid,
            ...(row.reportedFigures
              ? { reportedFigures: row.reportedFigures }
              : {}),
            attribution: row.attribution,
            statusEvidence: row.statusEvidence,
            evidence,
            recordHref: `${PROPOSALS_PATH}/${encodeURIComponent(row.id)}`,
          });
      }
      return {
        status: records.size ? 'records' : 'no-verified-records',
        records: [...records.values()],
        coverage:
          'Own-work coverage is incomplete: only imported proposal/award records with explicit sourced recipient attribution are included. Missing mappings are not zero funding. Canonical IDs are deduplicated; administration is not receipt. No totals are inferred.',
      };
    } catch (error) {
      this.logger.warn(
        `Own-work funding read failed for ${group.slug}: ${reasonOf(error)}`,
      );
      return {
        status: 'read-failed',
        records: [],
        coverage:
          'Own-work history could not be read; coverage is unavailable, not zero.',
        retryable: true,
      };
    }
  }
}
