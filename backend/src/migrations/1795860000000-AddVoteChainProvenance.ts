import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddVoteChainProvenance1795860000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE proposal_votes
      ADD COLUMN anchor_url text,
      ADD COLUMN anchor_hash text,
      ADD COLUMN anchor_fetched boolean NOT NULL DEFAULT false,
      ADD COLUMN vote_epoch integer,
      ADD COLUMN block_slot bigint,
      ADD COLUMN tx_index integer`);
    await runner.query(`CREATE INDEX proposal_votes_anchor_hash_idx
      ON proposal_votes (anchor_hash) WHERE anchor_hash IS NOT NULL`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP INDEX IF EXISTS proposal_votes_anchor_hash_idx');
    await runner.query(`ALTER TABLE proposal_votes
      DROP COLUMN tx_index, DROP COLUMN block_slot, DROP COLUMN vote_epoch,
      DROP COLUMN anchor_fetched, DROP COLUMN anchor_hash, DROP COLUMN anchor_url`);
  }
}
