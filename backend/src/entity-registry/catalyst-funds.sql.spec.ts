import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { CatalystProposals1798707600000 } from '../migrations/1798707600000-CatalystProposals';
import { readFundedEntities } from './catalyst-funds.reader';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

describe.skipIf(!url)('entities funded in a Catalyst fund', () => {
  const schema = `catalyst_funds_${randomUUID().replaceAll('-', '')}`;
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  });

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await db.initialize();
    await db.query(`CREATE TABLE entities(id text PRIMARY KEY, slug text NOT NULL,
        approved_claim_count int NOT NULL DEFAULT 0, active_wallet_link_count int NOT NULL DEFAULT 0);
      CREATE TABLE entity_details(entity_id text, field text, value jsonb);
      CREATE TABLE entity_slugs(slug text PRIMARY KEY,entity_id text);
      CREATE TABLE entity_records(id bigint PRIMARY KEY,entity_id text);
      INSERT INTO entities VALUES('e1','zeta'),('e2','alpha'),('e3','alpha-old'),('e4','unlinked');
      INSERT INTO entity_details VALUES('e1','name','"Zeta"'),('e2','name','"alpha Labs"');
      INSERT INTO entity_slugs VALUES('zeta','e1'),('alpha','e2'),('alpha-old','e3'),('unlinked','e4');
      INSERT INTO entity_records VALUES(1,'e3');
      CREATE FUNCTION entity_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'append-only'; END $$`);
    const runner = db.createQueryRunner();
    await new EntityMerges1796425500000().up(runner);
    await new CatalystProposals1798707600000().up(runner);
    await runner.release();
    await db.query(`
      INSERT INTO entity_merges(entity_id,into_entity_id,record_id) VALUES('e3','e2',1);
      INSERT INTO catalyst_proposals(id,title,fund,funding_status,read_at) VALUES
        ('a','A','Fund 12','funded',now()),('b','B','Fund 12','funded',now()),
        ('c','C','Fund 13','funded',now()),('d','D','Fund 1','funded',now()),
        ('e','E','Fund 13','not_approved',now());
      INSERT INTO catalyst_entity_reads VALUES
        ('zeta',now()),('alpha',now()),('alpha-old',now()),('gone',now()),('unlinked',now());
      INSERT INTO catalyst_entity_proposals(entity_slug,proposal_id) VALUES
        ('zeta','a'),('zeta','b'),('alpha','a'),('alpha-old','b'),('gone','a'),('unlinked','a'),
        ('alpha','c'),('zeta','e'),('zeta','d')`);
  });
  afterAll(async () => {
    if (db.isInitialized) await db.destroy();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.destroy();
  });

  it('names each linked entity once, by name, and only where a proposal was funded', async () => {
    const zeta = { slug: 'zeta', name: 'Zeta' };
    const alpha = { slug: 'alpha', name: 'alpha Labs' };
    const linked = ['zeta', 'alpha', 'alpha-old', 'gone'];
    expect(await readFundedEntities(db, [13, 12, 8], linked)).toEqual([
      { fund: 13, entities: [alpha] },
      { fund: 12, entities: [alpha, zeta] },
      { fund: 8, entities: [] },
    ]);
  });
});
