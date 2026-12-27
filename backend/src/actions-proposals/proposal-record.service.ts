import { ConfigService } from '@nestjs/config';
import { readProposalEntity } from '../entity-registry/entity-attribution.reader';
import { proposalEntitySource } from '../entity-registry/entity-attribution.contract';
import {
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  SyncedProposalsReader,
  upstreamFreshness,
} from './synced-proposals.reader';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { FundingGroupsService } from '../funding-groups/funding-groups.service';
import { GrantTrackRecordReader } from '../funding-groups/grant-track-record.reader';
import type { TrackRecord } from '../funding-groups/grant-rounds';
import {
  CycleMandateService,
  readIndexedAction,
} from '../funding-groups/cycle-mandate.service';
import { ProposalsService } from '../proposals/proposals.service';
import { proposalListSchema } from './proposal-list.contract';
import { sundaeProjectUrl } from './sundae-project-url';
import type {
  ContractSnapshot,
  ProposalDetailInput,
} from './proposal-detail.contract';

const missing = (reason: string) => ({
  availability: 'not imported' as const,
  reason,
});

/** A contract reader supplies source-dated snapshots; progress is computed from its actual milestone rows. */
export function contractProgress(
  contracts: ContractSnapshot[],
  aggregate?: ProposalDetailInput['adaParts'],
) {
  const matched = contracts.some((c) => c.link === 'matched');
  if (!contracts.length)
    return {
      mode: 'unavailable' as const,
      contracts,
      matched,
      ...missing('No vendor contract data has been imported.'),
    };
  if (contracts.some((c) => c.currency !== 'ADA')) {
    const complete = contracts.every((c) => c.milestones !== undefined);
    const milestones = contracts.flatMap((c) => c.milestones ?? []);
    return {
      mode: 'milestones' as const,
      contracts,
      matched,
      availability: complete
        ? ('measured' as const)
        : ('not imported' as const),
      completed: complete
        ? milestones.filter((m) => m.state === 'paid').length
        : null,
      total: complete ? milestones.length : null,
    };
  }
  if (aggregate)
    return {
      mode: 'ada' as const,
      contracts,
      matched,
      availability: 'measured' as const,
      parts: aggregate,
    };
  const complete = contracts.every((c) => c.parts !== undefined);
  return {
    mode: 'ada' as const,
    contracts,
    matched,
    availability: complete ? ('measured' as const) : ('not imported' as const),
    parts: complete
      ? contracts.reduce(
          (sum, c) => ({
            paid: sum.paid + c.parts.paid,
            scheduled: sum.scheduled + c.parts.scheduled,
            paused: sum.paused + c.parts.paused,
            cancelled: sum.cancelled + c.parts.cancelled,
          }),
          { paid: 0, scheduled: 0, paused: 0, cancelled: 0 },
        )
      : null,
  };
}

@Injectable()
export class ProposalRecordService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly groups: FundingGroupsService,
    private readonly actions: ProposalsService,
    private readonly mandates: CycleMandateService,
    private readonly config: ConfigService,
    @Optional() private readonly upstream?: SyncedProposalsReader,
    @Optional() private readonly tracks?: GrantTrackRecordReader,
  ) {}

  async findOne(id: string) {
    const storedMatches = await this.db.query<
      Array<{ group_slug: string; slug: string }>
    >(
      `SELECT c.group_slug,c.slug FROM funding_cycles c
       WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) r
         WHERE r->>'id'=$1 OR COALESCE(r->'detail'->'legacyIds','[]'::jsonb) ? $1) LIMIT 2`,
      [id],
    );
    const matches = [
      ...new Map(
        [
          ...storedMatches,
          ...((await this.upstream?.memberships(id)) ?? []),
        ].map((match) => [
          JSON.stringify([match.group_slug, match.slug]),
          match,
        ]),
      ).values(),
    ];
    if (!matches.length) return null;
    if (matches.length !== 1)
      throw new ServiceUnavailableException(
        'Proposal membership is ambiguous.',
      );
    const { group, cycle } = await this.groups.findCycle(
      matches[0].group_slug,
      matches[0].slug,
    );
    const parsed = cycle.proposalList
      ? proposalListSchema.safeParse(cycle.proposalList)
      : null;
    if (parsed && !parsed.success)
      throw new ServiceUnavailableException(
        'The cycle proposal snapshot is invalid.',
      );
    const stored = parsed?.data?.rows ?? [];
    const synced =
      group.mechanism?.kind === 'drep-poll' && cycle.round !== 'grant'
        ? await this.upstream?.read(group.slug, cycle, stored)
        : undefined;
    const rows = (synced?.rows ?? stored).filter(
      (r) =>
        r.id === id ||
        r.detail?.legacyIds.includes(id) ||
        r.upstream?.moduleId === id ||
        r.upstream?.ekklesiaId === id,
    );
    if (!rows.length && !storedMatches.length) return null;
    if (rows.length !== 1)
      throw new ServiceUnavailableException(
        'Proposal membership is inconsistent.',
      );
    const row = rows[0];
    const steps = [...cycle.steps].sort((a, b) => a.position - b.position);
    if (
      !row.reachedSteps.length ||
      row.reachedSteps.some((key) => !steps.some((s) => s.key === key))
    )
      throw new ServiceUnavailableException(
        'A proposal references an unknown cycle step.',
      );
    if (row.action && !cycle.actions.some((a) => a.id === row.action.id))
      throw new ServiceUnavailableException(
        'A proposal references an action outside this cycle.',
      );
    if (
      row.kind === 'award' &&
      (row.action ||
        group.fundingModel !== 'lump-sum' ||
        !row.recipientAddress ||
        !row.distributionTransaction)
    )
      throw new ServiceUnavailableException('Invalid lump-sum award record.');
    const current = Math.max(
      ...steps
        .filter((s) => row.reachedSteps.includes(s.key))
        .map((s) => s.position),
    );
    const detail = row.detail;
    const upstreamId = row.upstream?.moduleId ?? row.upstream?.ekklesiaId;
    const upstreamText = upstreamId
      ? synced?.details.get(upstreamId)
      : undefined;
    const distribution = contractProgress(
      detail?.contracts ?? [],
      detail?.adaParts,
    );
    const trackIds = [
      row.id,
      row.upstream?.moduleId,
      row.upstream?.ekklesiaId,
    ].filter((value): value is string => Boolean(value));
    const [action, mandateAction, entity, trackRecord] = await Promise.all([
      row.action
        ? readIndexedAction(
            this.actions,
            row.action.id,
            'The linked action was not found on chain.',
          )
        : Promise.resolve<null>(null),
      this.mandates.read(cycle),
      readProposalEntity(
        this.db,
        this.config.get<string>('CARDANO_NETWORK'),
        [group.slug, proposalEntitySource(group.slug, cycle.slug)],
        row.id,
      ),
      this.tracks
        ? this.tracks.read(trackIds)
        : Promise.resolve<TrackRecord | null>(null),
    ]);
    const sources = [
      ...(row.grant ? [row.grant.source] : []),
      ...(detail?.sources ?? []),
    ];
    for (const figure of [
      row.requested,
      row.awarded,
      row.paid,
      ...Object.values(row.reportedFigures ?? {}),
    ])
      if ('source' in figure) sources.push(figure.source);
    // A group's own sources describe the group and its other rounds, not a grant.
    const roundSources =
      row.kind === 'grant'
        ? cycle.sources
        : [...cycle.sources, ...group.sources];
    sources.push(
      ...roundSources.map((s) => ({
        name: s.label,
        url: s.url,
        readAt: s.readAt,
      })),
    );
    const uniqueSources = [
      ...new Map(sources.map((s) => [JSON.stringify(s), s])).values(),
    ];
    let vendor: unknown = row.vendor;
    let requested = row.requested;
    let paid = row.paid;
    if (row.kind === 'award') {
      vendor = {
        availability: 'not published',
        reason: 'The recipient name is not published.',
      };
      requested = {
        availability: 'not published',
        reason: 'The recipient amount asked for is not published.',
      };
    }
    if (distribution.mode === 'milestones')
      paid = {
        availability: 'not published',
        reason:
          'This contract pays in a non-ADA asset; use milestone progress, not ADA paid of ADA awarded.',
      };
    return {
      id: row.id,
      entity,
      kind: row.kind,
      grant: row.grant ?? null,
      trackRecord,
      title: row.title,
      group: {
        slug: group.slug,
        name: group.name,
        fundingModel: group.fundingModel,
        mechanism: group.mechanism,
      },
      cycle: {
        slug: cycle.slug,
        label: cycle.label,
        state: cycle.state,
        startDate: cycle.startDate,
        endDate: cycle.endDate,
        stale: synced?.source
          ? upstreamFreshness(synced.source).stale
          : cycle.stale,
      },
      steps: steps.map((step) => {
        let state = 'not reached';
        if (detail?.completed || step.position < current) state = 'reached';
        else if (step.position === current) state = 'at this step';
        return { ...step, state };
      }),
      vendor,
      administrator: detail?.administrator ?? null,
      requested,
      awarded: row.awarded,
      paid,
      poll: row.poll ? { proposalId: row.poll.proposalId } : null,
      reportedFigures: row.reportedFigures ?? null,
      overallReportedFigures: group.reportedFigures,
      roundReportedFigures: [
        ...group.reportedFigures,
        ...cycle.reportedFigures,
      ],
      action,
      mandateAction,
      lumpSumAction: row.kind === 'award' ? mandateAction : null,
      recipientAddress: row.recipientAddress,
      distributionTransaction: row.distributionTransaction,
      distribution: {
        ...distribution,
        contracts: distribution.contracts.map((contract) => ({
          ...contract,
          projectUrl: sundaeProjectUrl(contract),
        })),
        noMatchedContract:
          detail?.noMatchedContract ??
          missing('Unmatched contract balance has not been imported.'),
      },
      returned:
        detail?.returned ??
        missing('Treasury return scan has not been imported.'),
      offchainText: missing(
        'No off-chain proposal source text has been imported for this record.',
      ),
      ...(upstreamText
        ? {
            upstreamText,
            upstreamPoll: row.upstreamPoll ?? null,
            ekklesiaId: row.upstream?.ekklesiaId ?? null,
          }
        : {}),
      sources: uniqueSources,
    };
  }
}
