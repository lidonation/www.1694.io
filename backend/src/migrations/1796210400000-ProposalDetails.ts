import type { MigrationInterface, QueryRunner } from 'typeorm';
import details from '../funding-groups/data/proposal-details-2026-11-19.json';
// Same lock as editorial catalogue imports, frozen here for historical migration replay.
const FUNDING_CATALOGUE_LOCK_SQL = 'SELECT pg_advisory_xact_lock(1694, 369)';

export class ProposalDetails1796210400000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(FUNDING_CATALOGUE_LOCK_SQL);
    for (const row of details) {
      const detail = row.detail;
      await r.query(
        `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList,rows}',
        (SELECT jsonb_agg(CASE WHEN p->>'id'=$3 THEN p || jsonb_build_object('detail',$4::jsonb) ELSE p END ORDER BY n)
         FROM jsonb_array_elements(record->'proposalList'->'rows') WITH ORDINALITY AS rows(p,n)))
        WHERE group_slug=$1 AND slug=$2 AND EXISTS(SELECT 1 FROM jsonb_array_elements(record->'proposalList'->'rows') p WHERE p->>'id'=$3)`,
        [row.group, row.cycle, row.id, JSON.stringify(detail)],
      );
    }
  }
  async down(r: QueryRunner) {
    await r.query(FUNDING_CATALOGUE_LOCK_SQL);
    for (const row of details)
      await r.query(
        `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList,rows}',
        (SELECT jsonb_agg(CASE WHEN p->>'id'=$3 THEN p-'detail' ELSE p END ORDER BY n)
         FROM jsonb_array_elements(record->'proposalList'->'rows') WITH ORDINALITY AS rows(p,n)))
        WHERE group_slug=$1 AND slug=$2 AND EXISTS(SELECT 1 FROM jsonb_array_elements(record->'proposalList'->'rows') p WHERE p->>'id'=$3)`,
        [row.group, row.cycle, row.id],
      );
  }
}
