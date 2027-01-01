import { CycleMandateService } from '../funding-groups/cycle-mandate.service';
import {
  BadRequestException,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { proposalEntitySource } from '../entity-registry/entity-attribution.contract';
import { readProposalEntities } from '../entity-registry/entity-attribution.reader';
import { GrantTrackRecordReader } from '../funding-groups/grant-track-record.reader';
import { TreasuryFiguresService } from '../treasury-contracts/treasury-figures.service';
import { trackRecord } from '../funding-groups/grant-rounds';
import { FundingGroupsService } from '../funding-groups/funding-groups.service';
import { withPaymentLabels } from '../treasury-matches/withdrawal-labels.reader';
import { agreementPaid } from './agreement.contract';
import { listedWithdrawal, withdrawalDates } from './mir-withdrawal.contract';
import {
  proposalListSchema,
  type ProposalFigure,
} from './proposal-list.contract';

import {
  SyncedProposalsReader,
  upstreamFreshness,
} from './synced-proposals.reader';

const sharedKeys = new Set([
  'group',
  'cycle',
  'search',
  'sort',
  'order',
  'page',
  'onchain',
]);
type Query = Record<string, unknown>;

@Injectable()
export class CycleProposalsService {
  constructor(
    private readonly groups: FundingGroupsService,
    @Optional() private readonly mandates?: CycleMandateService,
    @Optional() private readonly upstream?: SyncedProposalsReader,
    @Optional() private readonly tracks?: GrantTrackRecordReader,
    @Optional() private readonly treasury?: TreasuryFiguresService,
    @Optional() @InjectDataSource() private readonly db?: DataSource,
    @Optional() private readonly config?: ConfigService,
  ) {}

  private async resolve(query: Query) {
    const menu = await this.groups.findAll();
    const requestedGroup =
      typeof query.group === 'string' ? query.group : 'intersect';
    const group =
      menu.find((g) => g.slug === requestedGroup) ??
      menu.find((g) => g.slug === 'intersect');
    if (!group)
      throw new ServiceUnavailableException(
        'Default funding group is not configured.',
      );
    if (group.fundingModel === 'not-applicable' && !group.mechanism)
      throw new BadRequestException({
        code: 'no_funding_process',
        group: group.slug,
        message: 'This directory entry has no funding process.',
      });
    const corrections: { group?: string; cycle?: string } = {};
    if (group.slug !== requestedGroup) corrections.group = requestedGroup;
    const requestedCycle =
      typeof query.cycle === 'string' ? query.cycle : undefined;
    const selected =
      !corrections.group &&
      requestedCycle &&
      group.cycles.some((c) => c.slug === requestedCycle)
        ? requestedCycle
        : group.defaultCycle;
    if (requestedCycle && requestedCycle !== selected)
      corrections.cycle = requestedCycle;
    if (!selected) return { group, cycle: null, corrections };
    const record = await this.groups.findCycle(group.slug, selected);
    return { ...record, corrections };
  }

  /** Every row that matches, in order. A group or cycle nobody knows is named in `scope.corrections`. */
  async select(query: Query) {
    const scope = await this.resolve(query);
    const allowed = new Set(scope.group.filters.map((f) => f.key));
    const payload = scope.cycle?.proposalList;
    const parsed = payload ? proposalListSchema.safeParse(payload) : null;
    if (parsed && !parsed.success)
      throw new ServiceUnavailableException(
        'The cycle proposal snapshot is invalid.',
      );
    const list = parsed?.success ? parsed.data : null;
    const synced =
      scope.cycle &&
      scope.group.mechanism.kind === 'drep-poll' &&
      scope.cycle.round !== 'grant'
        ? await this.upstream?.read(
            scope.group.slug,
            scope.cycle,
            list?.rows ?? [],
          )
        : undefined;
    const source = synced?.source;
    const syncedAt = source?.last_success_at?.toISOString() ?? null;
    const complete = !!(syncedAt || source?.frozen_at);
    if (source) allowed.add('pillar');
    // No payment made before governance has a governance action to be linked to.
    const onchain =
      scope.group.mechanism.kind === 'genesis-keys' ? undefined : query.onchain;
    const droppedFilters = Object.keys(query).filter(
      (key) =>
        query[key] !== undefined &&
        (key === 'onchain'
          ? onchain === undefined
          : !sharedKeys.has(key) && !allowed.has(key)),
    );
    const sort = typeof query.sort === 'string' ? query.sort : 'updatedAt';
    if (
      ['pollYesShare', 'pollResponses'].includes(sort) &&
      scope.group.mechanism.kind !== 'drep-poll'
    )
      throw new BadRequestException(
        'Poll-dependent sorting is available only for DRep-poll groups.',
      );
    if (scope.cycle && !payload && !complete)
      throw new ServiceUnavailableException({
        code: 'cycle_list_not_imported',
        group: scope.group.slug,
        cycle: scope.cycle.slug,
        message: 'This cycle proposal list has not been imported.',
      });
    const recorded = synced?.rows ?? list?.rows ?? [];
    const read = await withPaymentLabels(
      this.db,
      (await this.treasury?.rows(recorded)) ?? recorded,
    );
    const rows = read.map((row) => {
      if (
        row.action &&
        !scope.cycle?.actions.some((a) => a.id === row.action.id)
      )
        throw new ServiceUnavailableException(
          'A proposal references an action outside this cycle.',
        );
      const reached = scope.cycle?.steps
        .filter((s) => row.reachedSteps.includes(s.key))
        .sort((a, b) => b.position - a.position);
      if (
        !reached?.length ||
        row.reachedSteps.some(
          (key) => !scope.cycle?.steps.some((s) => s.key === key),
        )
      )
        throw new ServiceUnavailableException(
          'A proposal references an unknown cycle step.',
        );
      const publicRow = { ...row };
      delete publicRow.detail;
      return {
        ...publicRow,
        group: scope.group.slug,
        cycle: scope.cycle.slug,
        status: {
          key: row.upstream?.withdrawn ? 'withdrawn' : reached[0].key,
          label: row.upstream?.withdrawn ? 'Withdrawn' : reached[0].label,
          ...row.statusEvidence,
        },
        action: row.action
          ? {
              ...row.action,
              shortId: `${row.action.id.slice(0, 8)}…${row.action.id.slice(-5)}`,
            }
          : null,
      };
    });
    const cycleTotals = {
      onchain: rows.filter((r) => r.action !== null).length,
      ...(source
        ? {
            offchainOnly: rows.filter((row) => row.upstream && !row.action)
              .length,
          }
        : {}),
      submittedNotImported: complete
        ? { availability: 'measured' as const, value: synced?.skipped ?? 0 }
        : source
          ? {
              availability: 'not imported' as const,
              reason: 'No successful upstream sync yet.',
            }
          : (list?.submittedNotImported ?? {
              availability: 'not imported' as const,
              reason: 'No cycle proposal record has been imported.',
            }),
    };
    const search = (
      typeof query.search === 'string' ? query.search : ''
    ).toLocaleLowerCase();
    const filtered = rows.filter((row) => {
      if (
        search &&
        ![
          row.title,
          row.vendor?.value,
          row.recipientAddress,
          ...(row.mirWithdrawal?.transactions.map(({ hash }) => hash) ?? []),
        ]
          .join('\n')
          .toLocaleLowerCase()
          .includes(search)
      )
        return false;
      if (onchain === 'linked' && !row.action) return false;
      if (onchain === 'not-linked' && row.action) return false;
      return [...allowed].every((key) => {
        const values =
          typeof query[key] === 'string'
            ? query[key].split(',').filter(Boolean)
            : [];
        return (
          !values.length ||
          values.some((value) => row.filters[key]?.includes(value))
        );
      });
    });
    const direction = query.order === 'asc' ? 1 : -1;
    const sortValue = (row: (typeof rows)[number]): string | number | null => {
      if (row.mirWithdrawal && sort !== 'alphabetical')
        return sort === 'budget'
          ? Number(row.mirWithdrawal.paid)
          : withdrawalDates(row.mirWithdrawal).lastTransactionAt;
      if (sort === 'budget')
        return 'value' in row.requested ? row.requested.value : null;
      if (sort === 'alphabetical') return row.title;
      if (sort === 'conversationRate') return row.commentsCount ?? null;
      if (sort === 'pollYesShare')
        return row.upstreamPoll
          ? row.upstreamPoll.yesShare
          : (row.poll?.yesShare ?? null);
      if (sort === 'pollResponses')
        return row.upstreamPoll?.responses ?? row.poll?.responses ?? null;
      return row.updatedAt;
    };
    filtered.sort((a, b) => {
      const x = sortValue(a),
        y = sortValue(b);
      if (x === null || y === null) {
        if (x === y) return a.id.localeCompare(b.id);
        return x === null ? 1 : -1;
      }
      const compare =
        typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y), 'en');
      return compare * direction || a.id.localeCompare(b.id);
    });
    return {
      scope,
      readAt: source ? syncedAt : (list?.readAt ?? null),
      rows: filtered,
      cycleTotals,
      droppedFilters,
    };
  }

  async findAll(query: Query) {
    const { scope, readAt, rows, cycleTotals, droppedFilters } =
      await this.select(query);
    const page = typeof query.page === 'number' ? query.page : 1;
    return {
      group: scope.group.slug,
      cycle: scope.cycle?.slug ?? null,
      corrections: scope.corrections,
      droppedFilters,
      groupName: scope.group.name,
      cardContext: {
        groupName: scope.group.name,
        cycleLabel: scope.cycle?.label ?? null,
        cycleState: scope.cycle?.state ?? null,
        mechanism: scope.group.mechanism.kind,
        hasAwardReports: Boolean(
          scope.cycle?.proposalList?.rows.some(
            (row) =>
              row.kind === 'award' &&
              row.reportedFigures?.awarded &&
              'value' in row.reportedFigures.awarded,
          ),
        ),
        programmeRecord:
          scope.group.mechanism.kind === 'operating-group'
            ? (scope.group.mechanism.recordedAt[0] ?? null)
            : null,
      },
      mandateAction: this.mandates
        ? await this.mandates.read(scope.cycle)
        : null,
      cycleLabel: scope.cycle?.label ?? null,
      recordState: scope.cycle ? 'imported' : 'no-cycle',
      readAt,
      data: await this.withEntities(
        await this.withTrackRecords(
          rows
            .slice((page - 1) * 12, page * 12)
            .map((row) =>
              row.mirWithdrawal
                ? { ...row, mirWithdrawal: listedWithdrawal(row.mirWithdrawal) }
                : row,
            ),
        ),
        scope.group.slug,
        scope.cycle?.slug,
      ),
      total: rows.length,
      current_page: page,
      per_page: 12,
      last_page: Math.max(1, Math.ceil(rows.length / 12)),
      cycleTotals,
    };
  }

  /** Adds the entity behind each row, so its vendor can show a logo and link to its page. */
  private async withEntities<T extends { id: string }>(
    rows: T[],
    group: string,
    cycle: string | undefined,
  ) {
    if (!this.db || !cycle) return rows;
    const entities = await readProposalEntities(
      this.db,
      this.config?.get<string>('CARDANO_NETWORK'),
      [group, proposalEntitySource(group, cycle)],
      rows.map((row) => row.id),
    );
    return rows.map((row) => ({
      ...row,
      entity: entities.get(row.id) ?? null,
    }));
  }

  /** Adds a reviewed grant-history summary to linked rows; the detail page carries the full list. */
  private async withTrackRecords<
    T extends {
      id: string;
      upstream?: { moduleId?: string | null; ekklesiaId?: string | null };
    },
  >(rows: T[]) {
    const tracks = this.tracks;
    if (!tracks) return rows;
    const linked = rows.map((row) =>
      tracks.linked([row.id, row.upstream?.moduleId, row.upstream?.ekklesiaId]),
    );
    if (!linked.some(Boolean)) return rows;
    const rounds = await tracks.rounds();
    return rows.map((row, i) => {
      const link = linked[i];
      if (!link) return row;
      const record = trackRecord(tracks.group, link, rounds);
      return { ...row, trackRecord: { ...record, items: undefined } };
    });
  }

  async getFreshness(query: Query) {
    const { group, cycle } = await this.resolve(query);
    const source =
      cycle && group.mechanism.kind === 'drep-poll'
        ? await this.upstream?.source(group.slug, cycle.slug)
        : null;
    if (source && cycle)
      return {
        group: group.slug,
        cycle: cycle.slug,
        ...upstreamFreshness(source),
      };
    const final = cycle?.state === 'closed';
    return {
      group: group.slug,
      cycle: cycle?.slug ?? null,
      final,
      stale: cycle?.state === 'open' && cycle.stale,
      basis: final ? 'final-snapshot' : 'manual-cycle-flag',
      readAt: cycle?.proposalList?.readAt ?? null,
    };
  }

  async download(query: Query) {
    const { scope, rows } = await this.select(query);
    const cell = (value: string | number | null | undefined) => {
      let text = String(value ?? '');
      if (/^[\s\p{Cc}]*[=+@-]/u.test(text)) text = `'${text}`;
      return `"${text.replaceAll('"', '""')}"`;
    };
    const figure = (primary: ProposalFigure, report?: ProposalFigure) => {
      let chosen = primary;
      if (primary.availability !== 'measured') {
        if (report?.availability === 'measured') chosen = report;
        else if (!('value' in primary) && report && 'value' in report)
          chosen = report;
      }
      return 'value' in chosen
        ? [
            chosen.value,
            chosen.availability,
            chosen.source.name,
            chosen.source.url,
            chosen.source.readAt,
            chosen.mark,
            chosen.note,
          ]
        : [
            chosen.availability,
            chosen.availability,
            '',
            '',
            '',
            '',
            chosen.reason,
          ];
    };
    const header = [
      'group',
      'cycle',
      'id',
      'kind',
      'title',
      'vendor',
      'status',
      'action_id',
      'action_type',
      'action_status',
      'drep_yes_share',
      'recipient_address',
      'distribution_transaction',
      'module_proposal_id',
      'ekklesia_proposal_id',
      'pillar',
      ...['requested', 'awarded', 'paid'].flatMap((key) => [
        key,
        `${key}_availability`,
        `${key}_source`,
        `${key}_source_url`,
        `${key}_read_at`,
        `${key}_mark`,
        `${key}_note`,
      ]),
      'agreement_currency',
      'agreement_total',
      'agreement_paid',
      'requested_usd',
      'payout_price_usd',
      'withdrawal_pot',
      'withdrawal_epoch',
      'withdrawal_test',
      'withdrawal_paid_lovelace',
    ];
    const lines = rows.map((row) => [
      scope.group.slug,
      scope.cycle?.slug,
      row.id,
      row.kind,
      row.title,
      row.vendor?.value ??
        (row.mirWithdrawal ? 'not applicable' : 'not imported'),
      row.status.label,
      row.action?.id,
      row.action?.type,
      row.action?.status,
      row.action?.drepYesShare,
      row.recipientAddress,
      row.distributionTransaction,
      row.upstream?.moduleId,
      row.upstream?.ekklesiaId,
      row.filters.pillar?.join('; '),
      ...figure(row.requested, row.reportedFigures?.requested),
      ...figure(row.awarded, row.reportedFigures?.awarded),
      ...figure(row.paid, row.reportedFigures?.paid),
      row.agreement?.currency,
      row.agreement?.total,
      row.agreement && agreementPaid(row.agreement),
      row.memberRequest?.usd,
      // An unpaid request can still carry the price its round paid at.
      row.memberRequest?.outcome === 'paid'
        ? row.memberRequest.payoutPriceUsd
        : null,
      row.mirWithdrawal?.pot,
      row.mirWithdrawal?.epoch,
      row.mirWithdrawal && String(row.mirWithdrawal.test),
      row.mirWithdrawal?.paid,
    ]);
    return {
      filename: `proposals-${scope.group.slug}-${scope.cycle?.slug ?? 'no-cycle'}.csv`,
      csv:
        [header, ...lines]
          .map((line) => line.map(cell).join(','))
          .join('\r\n') + '\r\n',
    };
  }
}
