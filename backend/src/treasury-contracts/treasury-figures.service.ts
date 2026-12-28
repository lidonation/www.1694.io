import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import type { ProposalListRow } from '../actions-proposals/proposal-list.contract';
import { trackedRef, withChainFigures } from './action-distribution';
import { readTreasuryRecord } from './treasury-record.reader';

/** Replaces the stored payment figures of proposal rows with the chain's, in one read. */
export async function readRowsWithChainFigures(
  db: Pick<DataSource, 'query'>,
  rows: readonly ProposalListRow[],
): Promise<ProposalListRow[]> {
  const refs = rows.flatMap((row) => trackedRef(row) ?? []);
  if (!refs.length) return [...rows];
  const record = await readTreasuryRecord(db, refs);
  return rows.map((row) => withChainFigures(row, record));
}

@Injectable()
export class TreasuryFiguresService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  rows(rows: readonly ProposalListRow[]): Promise<ProposalListRow[]> {
    return readRowsWithChainFigures(this.db, rows);
  }
}
