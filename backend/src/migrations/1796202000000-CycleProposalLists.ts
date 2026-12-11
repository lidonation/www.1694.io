import type { MigrationInterface, QueryRunner } from 'typeorm';
import lists from '../funding-groups/data/proposal-lists-2026-11-19.json';

export class CycleProposalLists1796202000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    for (const list of lists)
      await r.query(
        `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList}',$3::jsonb) WHERE group_slug=$1 AND slug=$2`,
        [list.group, list.cycle, JSON.stringify(list.proposalList)],
      );
  }
  async down(r: QueryRunner) {
    for (const list of lists)
      await r.query(
        `UPDATE funding_cycles SET record=record-'proposalList' WHERE group_slug=$1 AND slug=$2`,
        [list.group, list.cycle],
      );
  }
}
