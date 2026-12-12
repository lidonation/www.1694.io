import { Injectable, Logger } from '@nestjs/common';
import { gatewayFailureReason } from 'src/governance/gateway-failure';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  GatewayActions,
  actionRef,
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
    // Voting, or voting closed at the end of its last epoch (pending).
    default:
      return { epoch: row.expiration, atEnd: true };
  }
}

type GatewayStatus =
  | Exclude<GovernanceActionStatus, 'voting' | 'pending'>
  | 'voting_open'
  | 'unknown';

/** The gateway's `unknown` is a closed vote whose outcome is not on chain yet. */
function gatewayStatus(status: GovernanceActionStatus): GatewayStatus {
  if (status === 'voting') return 'voting_open';
  return status === 'pending' ? 'unknown' : status;
}

function listLifecycle(status: GatewayStatus): GovernanceActionStatus {
  if (status === 'unknown') return 'pending';
  return status === 'voting_open' ? 'voting' : status;
}

const sum = (amounts: string[]) =>
  amounts.reduce((total, amount) => total + BigInt(amount), 0n).toString();

@Injectable()
export class GovernanceActionsService {
  private readonly logger = new Logger(GovernanceActionsService.name);

  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly governance: GovernanceService,
    private readonly gateway: GatewayActions,
  ) {}

  async list(query: GovernanceActionsQuery): Promise<GovernanceActionsPage> {
    const type = query.type ? governanceActionTypes[query.type] : undefined;
    const status = query.status && gatewayStatus(query.status);
    const search = query.q.trim()
      ? await this.gateway.searchProposals(
          query.q,
          {
            sort: query.sort,
            ...(type ? { action_type: type } : {}),
            ...(status ? { action_status: status } : {}),
          },
          { offset: (query.page - 1) * query.pageSize, size: query.pageSize },
        )
      : null;
    const [browse, found, chainEpoch] = await Promise.all([
      search
        ? null
        : this.gateway.browseProposals({
            page: query.page,
            limit: query.pageSize,
            sort: query.sort,
            ...(type ? { type } : {}),
            ...(status ? { status } : {}),
          }),
      search ? this.gateway.byIds(search.hits.map(actionRef)) : null,
      this.governance.getChainEpoch(),
    ]);
    const point = browse ?? search;
    const page: Row[] = browse
      ? browse.rows.map((row) => ({
          ...row,
          lifecycle: listLifecycle(row.status),
        }))
      : search.hits.map((hit) => {
          const row = found?.get(actionRef(hit));
          if (!row || row.governance_type !== hit.action_type)
            throw searchUnavailable();
          return {
            ...row,
            id: hit.id,
            lifecycle: listLifecycle(hit.status),
          };
        });
    const points = page.map(statusPoint);
    const [bounds, links, pageTotals, pageTitles] = await Promise.all([
      this.gateway.epochBounds(
        points.flatMap((p) => (p.epoch === null ? [] : [p.epoch])),
      ),
      this.curatedLinks(page.map(actionRef)),
      mapBounded(page, (row): Promise<string | null> | null =>
        row.governance_type === 'treasury_withdrawals'
          ? this.gateway.withdrawals(row).then(
              (rows) => sum(rows.map((w) => w.amountLovelace)),
              (error: unknown) => {
                this.logger.warn(
                  `Withdrawal total unavailable (${gatewayFailureReason(error)})`,
                );
                return null;
              },
            )
          : null,
      ),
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
    const total = point.total;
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
