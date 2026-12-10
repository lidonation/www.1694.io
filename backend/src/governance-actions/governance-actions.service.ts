import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  GatewayActions,
  actionRef,
  actionStatus,
  mapBounded,
  type GatewayAction,
} from 'src/governance/gateway-actions';
import { GovernanceService } from 'src/governance/governance.service';
import { searchUnavailable } from 'src/governance/gateway-governance-search';
import { anchorText } from './action-text';
import { publicActionType } from './action-record';
import { actionFreshness } from './governance-action-freshness';
import {
  governanceActionTypes,
  type GovernanceActionStatus,
  type GovernanceActionsQuery,
} from './governance-actions.schemas';
import { CURATED_LINKS_SQL } from './governance-actions.sql';
import type {
  GovernanceActionListRow,
  GovernanceActionsPage,
} from './governance-actions.types';

type Row = GatewayAction & { lifecycle: GovernanceActionStatus };
type CuratedLink = Pick<
  GovernanceActionListRow,
  'group' | 'cycle' | 'isMandate'
>;

const time = (value: string | null) =>
  value === null ? null : new Date(value).getTime();
const newest = (a: Row, b: Row) =>
  (time(b.submitted_at) ?? -Infinity) - (time(a.submitted_at) ?? -Infinity) ||
  a.id.localeCompare(b.id);
const oldest = (a: Row, b: Row) =>
  (time(a.submitted_at) ?? Infinity) - (time(b.submitted_at) ?? Infinity) ||
  a.id.localeCompare(b.id);

/** The epoch a status took effect in, and whether it took effect at that epoch's end. */
function statusPoint(row: Row): { epoch: number | null; atEnd: boolean } {
  switch (row.lifecycle) {
    case 'enacted':
      return { epoch: row.enacted_epoch, atEnd: false };
    case 'ratified':
      return { epoch: row.ratified_epoch, atEnd: false };
    case 'dropped':
      return { epoch: row.dropped_epoch, atEnd: false };
    case 'expired':
      return row.expired_epoch === null
        ? { epoch: row.expiration, atEnd: true }
        : { epoch: row.expired_epoch, atEnd: false };
    default:
      return { epoch: row.expiration, atEnd: true };
  }
}

const sum = (amounts: string[]) =>
  amounts.reduce((total, amount) => total + BigInt(amount), 0n).toString();

@Injectable()
export class GovernanceActionsService {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly governance: GovernanceService,
    private readonly gateway: GatewayActions,
  ) {}

  async list(query: GovernanceActionsQuery): Promise<GovernanceActionsPage> {
    const start = (query.page - 1) * query.pageSize;
    const type = query.type ? governanceActionTypes[query.type] : null;
    const search = query.q.trim()
      ? await this.gateway.searchProposals(
          query.q,
          {
            sort: query.sort,
            ...(type ? { action_type: type } : {}),
            ...(query.status
              ? {
                  action_status:
                    query.status === 'voting' ? 'voting_open' : query.status,
                }
              : {}),
          },
          { offset: start, size: query.pageSize },
        )
      : null;
    const [snapshot, found, chainEpoch] = await Promise.all([
      search ? null : this.gateway.snapshot(),
      search ? this.gateway.byIds(search.hits.map(actionRef)) : null,
      this.governance.getChainEpoch(),
    ]);
    const rows: Row[] = search
      ? search.hits.map((hit) => {
          const row = found?.get(actionRef(hit));
          if (!row || row.governance_type !== hit.action_type)
            throw searchUnavailable();
          let lifecycle: Row['lifecycle'];
          if (hit.status === 'unknown')
            lifecycle = actionStatus(row, search.epoch, true);
          else if (hit.status === 'voting_open') lifecycle = 'voting';
          else lifecycle = hit.status;
          return { ...row, id: hit.id, lifecycle };
        })
      : snapshot.actions
          .map((a) => ({ ...a, lifecycle: actionStatus(a, chainEpoch) }))
          .filter(
            (a) =>
              (!type || a.governance_type === type) &&
              (!query.status || a.lifecycle === query.status),
          );
    const totals = new Map<string, string>();
    const withdrawalTotal = async (row: Row) => {
      if (row.governance_type !== 'treasury_withdrawals') return null;
      if (!totals.has(row.id))
        totals.set(
          row.id,
          sum(
            (await this.gateway.withdrawals(row)).map((w) => w.amountLovelace),
          ),
        );
      return totals.get(row.id) ?? null;
    };
    if (!search) {
      if (query.sort === 'withdrawal')
        await mapBounded(
          rows.filter((r) => r.governance_type === 'treasury_withdrawals'),
          withdrawalTotal,
        );
      rows.sort(this.order(query.sort, totals));
    }
    const page = search ? rows : rows.slice(start, start + query.pageSize);
    const points = page.map(statusPoint);
    const [bounds, links, pageTotals, pageTitles] = await Promise.all([
      this.gateway.epochBounds(
        points.flatMap((p) => (p.epoch === null ? [] : [p.epoch])),
      ),
      this.curatedLinks(page.map(actionRef)),
      mapBounded(page, withdrawalTotal),
      search
        ? search.hits.map((hit) => hit.title)
        : mapBounded(page, async (row) =>
            anchorText(await this.gateway.anchor(row), 'title'),
          ),
    ]);
    const data = page.map((row, i): GovernanceActionListRow => {
      const { epoch, atEnd } = points[i];
      const bound = epoch === null ? undefined : bounds.get(epoch);
      const voting = row.lifecycle === 'voting';
      const link = links.get(actionRef(row));
      return {
        id: row.id,
        txHash: row.tx_hash,
        certIndex: row.cert_index,
        title: pageTitles[i],
        // A type newer than this release has no public slug, as before.
        type: publicActionType.get(row.governance_type) ?? null,
        status: row.lifecycle,
        statusEpoch: epoch,
        statusDate: (atEnd ? bound?.end : bound?.start) ?? null,
        expirationEpoch: voting ? row.expiration : null,
        expirationDate: voting ? (bound?.end ?? null) : null,
        submissionEpoch: row.submitted_epoch,
        submissionDate:
          row.submitted_at === null
            ? null
            : new Date(row.submitted_at).toISOString(),
        withdrawalTotalLovelace: pageTotals[i],
        group: link?.group ?? null,
        cycle: link?.cycle ?? null,
        isMandate: link?.isMandate ?? null,
      };
    });
    const total = search?.total ?? rows.length;
    const point = search ?? snapshot;
    return {
      data,
      totalItems: total,
      currentPage: query.page,
      itemsPerPage: query.pageSize,
      totalPages: Math.ceil(total / query.pageSize),
      ...actionFreshness(
        { updated_at: point.updatedAt, epoch: point.epoch },
        chainEpoch,
      ),
    };
  }

  private order(
    sort: GovernanceActionsQuery['sort'],
    totals: Map<string, string>,
  ): (a: Row, b: Row) => number {
    if (sort === 'oldest') return oldest;
    if (sort === 'ending')
      return (a, b) => {
        const av = a.lifecycle === 'voting';
        const bv = b.lifecycle === 'voting';
        if (av !== bv) return av ? -1 : 1;
        if (av && a.expiration !== b.expiration)
          return (a.expiration ?? Infinity) - (b.expiration ?? Infinity);
        return newest(a, b);
      };
    if (sort === 'withdrawal')
      return (a, b) => {
        const at = a.governance_type === 'treasury_withdrawals';
        const bt = b.governance_type === 'treasury_withdrawals';
        if (at !== bt) return at ? -1 : 1;
        if (at) {
          const diff =
            BigInt(totals.get(b.id) ?? '-1') - BigInt(totals.get(a.id) ?? '-1');
          if (diff !== 0n) return diff > 0n ? 1 : -1;
        }
        return newest(a, b);
      };
    return newest;
  }

  private async curatedLinks(
    refs: string[],
  ): Promise<Map<string, CuratedLink>> {
    if (!refs.length) return new Map();
    const rows = await this.db.query<
      Array<{ action_id: string; link: CuratedLink | null }>
    >(CURATED_LINKS_SQL, [refs]);
    return new Map(
      rows.flatMap((r) => (r.link ? [[r.action_id, r.link] as const] : [])),
    );
  }
}
