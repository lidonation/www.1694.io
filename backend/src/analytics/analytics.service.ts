import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { cachedChainEpoch } from '../governance/profile-metrics';
import { MAINNET_NET_CHANGE_LIMIT } from './net-change-limit';
import {
  TREASURY_GROUPS_SQL,
  TREASURY_HISTORY_SQL,
  TREASURY_WITHDRAWALS_SQL,
} from './analytics.sql';
import type { TreasuryQuery } from './analytics.schemas';
import type {
  AnalyticsPart,
  AnalyticsSource,
  AmountCount,
  TreasuryAnalytics,
  TreasuryGroupData,
  TreasuryWithdrawalData,
} from './analytics.types';

type EpochRow = {
  epoch: number;
  treasury: string;
  reserves: string;
  fees: string;
  deposits_stake: string;
  deposits_drep: string;
  deposits_proposal: string;
  income_fees: string | null;
  income_reserves: string | null;
  withdrawals_paid: string;
  withdrawals_unpaid: string;
  legacy_treasury_rewards: string;
  complete: boolean;
  income_derived: boolean;
  incomplete_reason: string | null;
};
type MovementRow = {
  epoch: number;
  kind: 'donation' | 'proposal_deposit' | 'pool_deposit' | 'pot_transfer';
  reference: string;
  amount: string;
  tx_hash: string;
  occurred_at: string;
  paying_addresses: { address: string; stake_address: string | null }[] | null;
};
type HistoryRow = {
  first_epoch: number | null;
  latest_epoch: number | null;
  read_at: string | null;
  epochs: EpochRow[];
  movements: MovementRow[];
};
type WithdrawalRow = {
  id: string;
  tx_hash: string;
  cert_index: number;
  submission_epoch: number | null;
  enacted_epoch: number | null;
  ratified_epoch: number | null;
  dropped_epoch: number | null;
  expired_epoch: number | null;
  expiration_epoch: number | null;
  facts_version: number;
  withdrawal_total_lovelace: string | null;
  amount: string | null;
};
type WithdrawalSnapshot = {
  latest_epoch: number | null;
  read_at: string | null;
  rows: WithdrawalRow[];
};
type GroupRow = {
  slug: string;
  name: string;
  links: { action: string; url: string; readAt: string }[];
};
const HISTORY_SOURCE = 'db-sync / treasury history';
const WITHDRAWAL_SOURCE = 'proposals / proposal_withdrawals';
const GROUP_SOURCE = 'curated funding groups / proposals';
const timestamp = (value: string | null) =>
  value ? new Date(value).toISOString() : null;
const amountCount = (): AmountCount => ({ amount: '0', count: 0 });
function add(target: AmountCount, amount: string) {
  target.amount = (BigInt(target.amount) + BigInt(amount)).toString();
  target.count++;
}
function part<T>(
  source: AnalyticsSource,
  onRecordFrom: number | null,
  data: T | null,
  reasons: string[] = [],
): AnalyticsPart<T> {
  let status: AnalyticsPart<T>['status'] = 'complete';
  if (data === null) status = 'unavailable';
  else if (reasons.length) status = 'partial';
  return {
    status,
    source,
    onRecordFrom,
    data,
    reasons,
  };
}
const failed = <T>(name: string, reason: string): AnalyticsPart<T> =>
  part<T>(
    { name, latestEpoch: null, readAt: null, readAtKind: null },
    null,
    null,
    [reason],
  );
const enactedAt = (p: WithdrawalRow, to: number) =>
  p.enacted_epoch !== null && p.enacted_epoch <= to;
const occurred = (epoch: number | null, to: number) =>
  epoch !== null && epoch <= to;
function knownWithdrawals(rows: WithdrawalRow[]) {
  return rows.every(
    (p) =>
      p.facts_version >= 1 &&
      p.submission_epoch !== null &&
      p.amount !== null &&
      /^\d+$/.test(p.amount) &&
      p.withdrawal_total_lovelace !== null &&
      BigInt(p.amount) === BigInt(p.withdrawal_total_lovelace),
  );
}
function withdrawalData(
  rows: WithdrawalRow[],
  from: number,
  to: number,
  start: number,
): TreasuryWithdrawalData {
  const data: TreasuryWithdrawalData = {
    series: [],
    period: amountCount(),
    requested: amountCount(),
    enacted: amountCount(),
    inVoting: amountCount(),
    expired: amountCount(),
    other: amountCount(),
  };
  const perEpoch = new Map<number, AmountCount>();
  let running = 0n;
  for (const p of rows) {
    const amount = p.amount;
    add(data.requested, amount);
    if (enactedAt(p, to)) {
      add(data.enacted, amount);
      if (p.enacted_epoch < from) running += BigInt(amount);
      else {
        const bucket = perEpoch.get(p.enacted_epoch) ?? amountCount();
        add(bucket, amount);
        perEpoch.set(p.enacted_epoch, bucket);
        add(data.period, amount);
      }
    } else if (
      occurred(p.expired_epoch, to) ||
      (p.expiration_epoch !== null &&
        p.expiration_epoch < to &&
        !occurred(p.ratified_epoch, to) &&
        !occurred(p.dropped_epoch, to))
    )
      add(data.expired, amount);
    else if (!occurred(p.ratified_epoch, to) && !occurred(p.dropped_epoch, to))
      add(data.inVoting, amount);
    else add(data.other, amount);
  }
  for (let epoch = Math.max(from, start); epoch <= to; epoch++) {
    const bucket = perEpoch.get(epoch) ?? amountCount();
    running += BigInt(bucket.amount);
    data.series.push({ epoch, ...bucket, runningTotal: running.toString() });
  }
  return data;
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(BlockfrostService) private readonly chain: BlockfrostService,
  ) {}

  async treasury(query: TreasuryQuery): Promise<TreasuryAnalytics> {
    const network = this.config.get<string>('CARDANO_NETWORK');
    if (network !== 'mainnet' && network !== 'preview')
      throw new ServiceUnavailableException(
        'Treasury analytics is not configured for this network',
      );
    // The shared epoch is cached and coalesced; it bounds the history read to the period.
    const chainEpoch = await cachedChainEpoch(this.chain);
    if (chainEpoch === null)
      this.logger.warn(
        'Chain epoch unavailable; using the treasury checkpoint',
      );
    // Query only held records; an arbitrarily distant requested end cannot allocate a huge series.
    const historyResult = await this.db
      .query<HistoryRow[]>(TREASURY_HISTORY_SQL, [
        network,
        query.from ?? null,
        query.to ?? 2147483647,
        chainEpoch,
      ])
      .then((rows) => rows[0] ?? null)
      .catch<HistoryRow | null>((error: unknown) => {
        this.sourceFailed(HISTORY_SOURCE, error);
        return null;
      });
    const horizon = chainEpoch ?? historyResult?.latest_epoch;
    if (horizon === null || horizon === undefined)
      throw new ServiceUnavailableException(
        'The current epoch and treasury history are unavailable',
      );
    const to = Math.min(query.to ?? horizon, horizon);
    const from = query.from ?? Math.max(0, to - 72);
    if (from > to)
      throw new BadRequestException({
        code: 'invalid_period',
        message: 'First epoch must not be after last epoch after clamping',
      });
    const period = {
      from,
      to,
      requestedTo: query.to ?? null,
      clamped: query.to !== undefined && query.to > to,
      horizonSource:
        chainEpoch === null
          ? ('treasury_history' as const)
          : ('chain' as const),
    };
    const [withdrawalResult, groupResult] = await Promise.allSettled([
      this.db.query<WithdrawalSnapshot[]>(TREASURY_WITHDRAWALS_SQL, [to]),
      this.db.query<GroupRow[]>(TREASURY_GROUPS_SQL),
    ]);
    if (withdrawalResult.status === 'rejected')
      this.sourceFailed(WITHDRAWAL_SOURCE, withdrawalResult.reason);
    if (groupResult.status === 'rejected')
      this.sourceFailed(GROUP_SOURCE, groupResult.reason);
    const snapshot =
      withdrawalResult.status === 'fulfilled'
        ? withdrawalResult.value[0]
        : null;
    const hasReceipt =
      snapshot?.latest_epoch !== null &&
      snapshot?.latest_epoch !== undefined &&
      snapshot?.read_at !== null;
    const proposalTo = hasReceipt ? Math.min(to, snapshot.latest_epoch) : to;
    const proposals = hasReceipt
      ? snapshot.rows.filter(
          (p) =>
            p.submission_epoch === null || p.submission_epoch <= proposalTo,
        )
      : null;
    const proposalSource: AnalyticsSource = {
      name: WITHDRAWAL_SOURCE,
      readAtKind: 'successful_sync',
      latestEpoch: snapshot?.latest_epoch ?? null,
      readAt: timestamp(snapshot?.read_at ?? null),
    };
    const proposalReasons =
      hasReceipt && to > proposalTo ? ['proposals_behind'] : [];
    const governanceStart =
      network === 'mainnet'
        ? 507
        : Math.min(
            ...(proposals ?? []).map((p) => p.submission_epoch ?? to),
            to,
          );
    const known = proposals !== null && knownWithdrawals(proposals);
    const withdrawalFailure =
      withdrawalResult.status === 'rejected'
        ? 'source_read_failed'
        : 'proposal_receipt_or_facts_incomplete';
    const withdrawals = known
      ? part(
          proposalSource,
          governanceStart,
          withdrawalData(proposals, from, proposalTo, governanceStart),
          proposalReasons,
        )
      : part<TreasuryWithdrawalData>(proposalSource, governanceStart, null, [
          withdrawalFailure,
        ]);
    const history =
      historyResult &&
      historyResult.latest_epoch !== null &&
      historyResult.read_at !== null &&
      historyResult.first_epoch !== null
        ? historyResult
        : null;
    const hSource: AnalyticsSource = {
      name: HISTORY_SOURCE,
      readAtKind: 'successful_sync',
      latestEpoch: history?.latest_epoch ?? null,
      readAt: timestamp(history?.read_at ?? null),
    };
    const epochs =
      history?.epochs.filter((e) => e.epoch >= from && e.epoch <= to) ?? [];
    const movements =
      history?.movements.filter((m) => m.epoch >= from && m.epoch <= to) ?? [];
    const reasons: string[] = [];
    if (history) {
      const first = Math.max(from, history.first_epoch);
      const end = Math.min(to, history.latest_epoch);
      if (epochs.length !== Math.max(0, end - first + 1))
        reasons.push('history_gap');
      if (to > history.latest_epoch) reasons.push('history_behind');
    } else reasons.push('source_unavailable');
    const incomplete = epochs
      .filter((e) => !e.complete)
      .map((e) => `epoch_${e.epoch}:${e.incomplete_reason}`);
    const movementTotals = new Map<
      number,
      { donations: bigint; transfers: bigint }
    >();
    for (const m of movements) {
      const sums = movementTotals.get(m.epoch) ?? {
        donations: 0n,
        transfers: 0n,
      };
      if (m.kind === 'pot_transfer') sums.transfers += BigInt(m.amount);
      else sums.donations += BigInt(m.amount);
      movementTotals.set(m.epoch, sums);
    }
    const sumMovements = (epoch: number, transfers = false) =>
      (
        movementTotals.get(epoch)?.[transfers ? 'transfers' : 'donations'] ?? 0n
      ).toString();
    const pots = part(
      hSource,
      history?.first_epoch ?? null,
      history
        ? epochs.map((e) => ({
            epoch: e.epoch,
            balance: e.treasury,
            reserves: e.reserves,
            fees: e.fees,
            depositsStake: e.deposits_stake,
            depositsDrep: e.deposits_drep,
            depositsProposal: e.deposits_proposal,
          }))
        : null,
      reasons,
    );
    const income = part(
      hSource,
      history?.first_epoch ?? null,
      history
        ? epochs.map((e) => ({
            epoch: e.epoch,
            fromFees: e.income_fees,
            fromReserves: e.income_reserves,
            derived: e.income_derived,
            donations: sumMovements(e.epoch),
            potTransfers: sumMovements(e.epoch, true),
            complete: e.complete,
          }))
        : null,
      [...reasons, ...incomplete],
    );
    const donations: TreasuryAnalytics['donations'] = part(
      hSource,
      history?.first_epoch ?? null,
      history
        ? {
            series: epochs.map((e) => ({
              epoch: e.epoch,
              amount: sumMovements(e.epoch),
            })),
            rows: movements
              .filter((m) => m.kind !== 'pot_transfer')
              .map((m) => ({
                epoch: m.epoch,
                reference: m.reference,
                transaction: m.tx_hash,
                amount: m.amount,
                occurredAt: timestamp(m.occurred_at),
                payingAddresses: m.paying_addresses,
                kind:
                  m.kind === 'donation' ? 'donation' : 'deposit_not_returned',
                depositKind:
                  m.kind === 'proposal_deposit' || m.kind === 'pool_deposit'
                    ? m.kind
                    : null,
                donorName: null,
              })),
          }
        : null,
      [...reasons, ...incomplete],
    );
    const enactedByEpoch = new Map(
      withdrawals.data?.series.map((s) => [
        s.epoch,
        { amount: s.amount, count: s.count },
      ]) ?? [],
    );
    const out = part(
      { ...hSource, name: `${HISTORY_SOURCE} / ${WITHDRAWAL_SOURCE}` },
      history?.first_epoch ?? null,
      history
        ? epochs.map((e) => ({
            epoch: e.epoch,
            paid: e.withdrawals_paid,
            unpaid: e.withdrawals_unpaid,
            legacyTreasuryRewards: e.legacy_treasury_rewards,
            enacted:
              enactedByEpoch.get(e.epoch) ??
              (e.epoch < governanceStart && known ? amountCount() : null),
          }))
        : null,
      [
        ...reasons,
        ...incomplete,
        ...(!known ? ['withdrawals_unavailable'] : proposalReasons),
      ],
    );
    const limit = MAINNET_NET_CHANGE_LIMIT;
    const netChangeLimit: TreasuryAnalytics['netChangeLimit'] =
      network !== 'mainnet'
        ? failed('curated Net Change Limit', 'no_curated_limit_for_network')
        : part(
            {
              name: 'curated Net Change Limit / proposals',
              readAtKind: 'successful_sync',
              latestEpoch: proposalSource.latestEpoch,
              readAt: proposalSource.readAt,
            },
            limit.firstEpoch,
            {
              ...limit,
              inForce: to >= limit.firstEpoch && to <= limit.lastEpoch,
              throughEpoch: Math.min(proposalTo, limit.lastEpoch),
              withdrawn: known
                ? proposals
                    .filter(
                      (p) =>
                        p.enacted_epoch !== null &&
                        p.enacted_epoch >= limit.firstEpoch &&
                        p.enacted_epoch <=
                          Math.min(proposalTo, limit.lastEpoch),
                    )
                    .reduce((n, p) => n + BigInt(p.amount), 0n)
                    .toString()
                : null,
            },
            known ? proposalReasons : ['withdrawals_unavailable'],
          );
    const byGroup = this.groups(
      groupResult,
      known ? proposals : null,
      from,
      proposalTo,
      proposalSource,
      proposalReasons,
      network === 'mainnet' ? 571 : governanceStart,
    );
    return {
      network,
      chainEpoch,
      period,
      pots,
      income,
      donations,
      out,
      withdrawals,
      netChangeLimit,
      byGroup,
    };
  }

  /** Responses carry only a bounded reason; the cause stays in the server log. */
  private sourceFailed(source: string, error: unknown) {
    const reason = error instanceof Error ? error.message : 'unknown error';
    this.logger.warn(`Treasury analytics source ${source} failed: ${reason}`);
  }

  private groups(
    result: PromiseSettledResult<GroupRow[]>,
    proposals: WithdrawalRow[] | null,
    from: number,
    to: number,
    source: AnalyticsSource,
    reasons: string[],
    start: number,
  ): AnalyticsPart<TreasuryGroupData> {
    if (result.status === 'rejected')
      return failed(GROUP_SOURCE, 'source_read_failed');
    if (!proposals) return failed(GROUP_SOURCE, 'withdrawals_unavailable');
    const rows = result.value;
    const groups = rows.map((g) => ({
      slug: g.slug,
      name: g.name,
      ...amountCount(),
      sources: [
        ...new Map(
          g.links.map((l) => [
            `${l.url}:${l.readAt}`,
            { url: l.url, readAt: l.readAt },
          ]),
        ).values(),
      ],
    }));
    const groupsByAction = new Map<string, Set<string>>();
    const groupAmounts = new Map(groups.map((g) => [g.slug, g]));
    for (const g of rows)
      for (const link of g.links) {
        const slugs = groupsByAction.get(link.action) ?? new Set<string>();
        slugs.add(g.slug);
        groupsByAction.set(link.action, slugs);
      }
    const noGroupLinked = amountCount();
    let total = 0n;
    let ambiguous = false;
    for (const p of proposals.filter(
      (p) =>
        p.enacted_epoch !== null &&
        p.enacted_epoch >= from &&
        p.enacted_epoch <= to,
    )) {
      const key = `${p.tx_hash}#${p.cert_index}`;
      const links = [...(groupsByAction.get(key) ?? [])];
      if (links.length === 1) add(groupAmounts.get(links[0]), p.amount);
      else {
        add(noGroupLinked, p.amount);
        if (links.length > 1) ambiguous = true;
      }
      total += BigInt(p.amount);
    }
    return part(
      {
        name: GROUP_SOURCE,
        latestEpoch: source.latestEpoch,
        readAt: source.readAt,
        readAtKind: source.readAtKind,
      },
      start,
      { groups, noGroupLinked, total: total.toString() },
      [...reasons, ...(ambiguous ? ['ambiguous_group_links'] : [])],
    );
  }
}
