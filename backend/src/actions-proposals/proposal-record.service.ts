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
import { contractProgress } from './proposal-detail.contract';
import {
  publicDistribution,
  rowDistribution,
  trackedRef,
} from '../treasury-contracts/action-distribution';
import { withPaymentLabels } from '../treasury-matches/withdrawal-labels.reader';
import { requestedFigure } from './proposal-funding';
import { readSundaeEvidence } from '../treasury-contracts/milestone-evidence';
import { readKindOfWork } from '../kinds-of-work/kinds-of-work.reader';
import { readTreasuryRecord } from '../treasury-contracts/treasury-record.reader';

const missing = (reason: string) => ({
  availability: 'not imported' as const,
  reason,
});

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
    const [row] = await withPaymentLabels(this.db, rows);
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
      !row.agreement &&
      !row.mirWithdrawal &&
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
    const ref = trackedRef(row);
    const trackIds = [
      row.id,
      row.upstream?.moduleId,
      row.upstream?.ekklesiaId,
    ].filter((value): value is string => Boolean(value));
    const [
      action,
      mandateAction,
      entity,
      trackRecord,
      live,
      sundae,
      kindOfWork,
    ] = await Promise.all([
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
      ref
        ? readTreasuryRecord(this.db, [ref]).then((record) =>
            rowDistribution(row, record),
          )
        : Promise.resolve<null>(null),
      ref ? readSundaeEvidence(this.db, ref) : Promise.resolve<null>(null),
      readKindOfWork(
        this.db,
        this.config.get<string>('CARDANO_NETWORK'),
        { subject: 'proposal', instanceId: null, ref: row.id },
        trackIds,
      ),
    ]);
    // Without an action there is no contract to read: a lump-sum award or a grant.
    const distribution = live
      ? publicDistribution(live, sundae)
      : contractProgress([]);
    const sources = [
      ...(row.grant ? [row.grant.source] : []),
      ...(row.memberRequest ? [row.memberRequest.source] : []),
      ...(row.agreement ? [row.agreement.source] : []),
      ...(row.mirWithdrawal ? [row.mirWithdrawal.source] : []),
      ...(detail?.sources ?? []),
      ...(live?.contracts.map((c) => c.source) ?? []),
    ];
    for (const figure of [
      row.requested,
      row.awarded,
      live?.paid ?? row.paid,
      ...Object.values(row.reportedFigures ?? {}),
    ])
      if ('source' in figure) sources.push(figure.source);
    // A group's own sources describe the group and its other rounds, not one request.
    const roundSources =
      row.kind === 'grant' || row.memberRequest || row.agreement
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
    if (
      row.kind === 'award' &&
      !row.memberRequest &&
      !row.agreement &&
      !row.mirWithdrawal
    ) {
      vendor = {
        availability: 'not published',
        reason: 'The recipient name is not published.',
      };
    }
    return {
      id: row.id,
      entity,
      kind: row.kind,
      kindOfWork,
      grant: row.grant ?? null,
      memberRequest: row.memberRequest ?? null,
      agreement: row.agreement ?? null,
      mirWithdrawal: row.mirWithdrawal ?? null,
      paymentLabel: row.paymentLabel ?? null,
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
      requested: requestedFigure(row),
      awarded: row.awarded,
      paid: live?.paid ?? row.paid,
      poll: row.poll ? { proposalId: row.poll.proposalId } : null,
      reportedFigures: row.reportedFigures ?? null,
      overallReportedFigures: group.reportedFigures,
      roundReportedFigures: [
        ...group.reportedFigures,
        ...cycle.reportedFigures,
      ],
      action,
      mandateAction,
      lumpSumAction:
        row.kind === 'award' && !row.agreement ? mandateAction : null,
      recipientAddress: row.recipientAddress,
      distributionTransaction: row.distributionTransaction,
      distribution: {
        ...distribution,
        noMatchedContract:
          live?.noMatchedContract ??
          detail?.noMatchedContract ??
          missing('Unmatched contract balance has not been imported.'),
      },
      returned:
        live?.returned ??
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
