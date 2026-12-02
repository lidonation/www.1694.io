import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { escapeLikePattern } from 'src/common/like-pattern';
import { GovernanceService } from 'src/governance/governance.service';
import {
  governanceActionTypes,
  type GovernanceActionsQuery,
} from './governance-actions.schemas';
import type {
  GovernanceActionListRow,
  GovernanceActionsPage,
} from './governance-actions.types';
import { governanceActionsSql } from './governance-actions.sql';

@Injectable()
export class GovernanceActionsService {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly governance: GovernanceService,
  ) {}

  async list(query: GovernanceActionsQuery): Promise<GovernanceActionsPage> {
    const chainEpoch = await this.governance.getChainEpoch();
    const search = query.q ? `%${escapeLikePattern(query.q)}%` : '';
    const [page] = await this.db.query<
      Array<{
        data: GovernanceActionListRow[];
        total_items: string;
        updated_at: Date | null;
        epoch: number | null;
      }>
    >(governanceActionsSql(query.sort), [
      chainEpoch,
      search,
      query.type ? governanceActionTypes[query.type] : null,
      query.status ?? null,
      query.pageSize,
      (query.page - 1) * query.pageSize,
    ]);
    const totalItems = Number(page.total_items);
    const updatedAt = isoDate(page.updated_at);
    return {
      data: page.data.map((row) => ({
        ...row,
        statusDate: isoDate(row.statusDate),
        expirationDate: isoDate(row.expirationDate),
        submissionDate: isoDate(row.submissionDate),
      })),
      totalItems,
      currentPage: query.page,
      itemsPerPage: query.pageSize,
      totalPages: Math.ceil(totalItems / query.pageSize),
      updatedAt,
      epoch: page.epoch,
      chainEpoch,
      stale:
        updatedAt !== null &&
        page.epoch !== null &&
        chainEpoch !== null &&
        chainEpoch >= page.epoch
          ? chainEpoch - page.epoch > 2
          : null,
    };
  }
}
function isoDate(raw: Date | string | null): string | null {
  if (raw === null) return null;
  const time = new Date(raw).getTime();
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}
