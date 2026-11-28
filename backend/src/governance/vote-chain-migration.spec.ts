import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DataSource, QueryRunner } from 'typeorm';
import { AddVoteChainProvenance1795860000000 } from '../migrations/1795860000000-AddVoteChainProvenance';
const url = process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)('vote provenance migration on PostgreSQL', () => {
  let db: DataSource;
  let runner: QueryRunner;
  beforeAll(async () => {
    db = await new DataSource({ type: 'postgres', url }).initialize();
    runner = db.createQueryRunner();
    await runner.connect();
  });
  afterAll(async () => {
    await runner?.release();
    if (db?.isInitialized) await db.destroy();
  });
  it('preserves existing rows with unknown anchor provenance and rolls back without losing votes', async () => {
    await runner.query(
      'CREATE TEMP TABLE proposal_votes (id integer); INSERT INTO proposal_votes VALUES (1)',
    );
    const migration = new AddVoteChainProvenance1795860000000();
    await migration.up(runner);
    expect(await runner.query('SELECT * FROM proposal_votes')).toEqual([
      {
        id: 1,
        anchor_url: null,
        anchor_hash: null,
        anchor_fetched: false,
        vote_epoch: null,
        block_slot: null,
        tx_index: null,
      },
    ]);
    expect(
      await runner.query(
        "SELECT indexname FROM pg_indexes WHERE indexname='proposal_votes_anchor_hash_idx'",
      ),
    ).toHaveLength(1);
    await migration.down(runner);
    expect(await runner.query('SELECT * FROM proposal_votes')).toEqual([
      { id: 1 },
    ]);
  });
});
