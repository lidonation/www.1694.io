import { existsSync } from 'node:fs';
import 'reflect-metadata';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { DataSource, type MigrationInterface } from 'typeorm';
import { randomUUID } from 'node:crypto';
import initial from './data/public-record-2026-11-19.json';
import {
  seedEntityCatalogue,
  entityCatalogueChecksum,
} from './entity-registry.seed';
import { EntityRecordsRepository } from './entity-records.repository';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityTieRoles1797001008000 } from '../migrations/1797001008000-EntityTieRoles';
import { EntityCatalogueV21797001110000 } from '../migrations/1797001110000-EntityCatalogueV2';
import { EntityCatalogueV31797001111000 } from '../migrations/1797001111000-EntityCatalogueV3';
import { EntityCatalogueLogos1797001112000 } from '../migrations/1797001112000-EntityCatalogueLogos';
import { EntityDRepLinks1798200838000 } from '../migrations/1798200838000-EntityDRepLinks';
import { EntityDRepCatalogue1798200839000 } from '../migrations/1798200839000-EntityDRepCatalogue';
import { OrionFundEntity1798570800000 } from '../migrations/1798570800000-OrionFundEntity';
import { DraperDragonLogo1798574400000 } from '../migrations/1798574400000-DraperDragonLogo';
import { readActionEntity, readDRepEntity } from './entity-attribution.reader';
import { ENTITY_ACTIONS_SQL } from './entity-profile.sql';

const databaseUrl =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

describe.skipIf(!databaseUrl)('entity registry PostgreSQL', () => {
  let db: DataSource, admin: DataSource;
  let originalRelations: unknown, originalFunctions: unknown;
  const schema = `entities_${randomUUID().replaceAll('-', '')}`;
  const migration = new EntityRegistry1796400000000();
  const tieRoles = new EntityTieRoles1797001008000();
  const runInTransaction = async (m: MigrationInterface) => {
    const r = db.createQueryRunner();
    await r.connect();
    await r.startTransaction();
    try {
      await m.up(r);
      await r.commitTransaction();
    } catch (e) {
      await r.rollbackTransaction();
      throw e;
    } finally {
      await r.release();
    }
  };
  beforeAll(async () => {
    admin = await new DataSource({
      type: 'postgres',
      url: databaseUrl,
    }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url: databaseUrl,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const r = db.createQueryRunner();
    await r.connect();
    try {
      await new FundingGroups1796175000000().up(r);
      originalRelations = await db.query(
        `SELECT relname,relkind FROM pg_class WHERE relnamespace=$1::regnamespace ORDER BY relname`,
        [schema],
      );
      originalFunctions = await db.query(
        `SELECT proname FROM pg_proc WHERE pronamespace=$1::regnamespace ORDER BY proname`,
        [schema],
      );
      await r.startTransaction();
      try {
        await migration.up(r);
        await tieRoles.up(r);
        await r.commitTransaction();
      } catch (e) {
        await r.rollbackTransaction();
        throw e;
      }
    } finally {
      await r.release();
    }
  });
  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.destroy();
    }
  });
  // Runs first: later tests add their own ties, which take the default role.
  it('backfills administrator ties except where Intersect is the vendor', async () => {
    expect(
      await db.query(
        `SELECT entity_id,role,count(*)::int AS n FROM entity_governance_actions
        GROUP BY entity_id,role ORDER BY entity_id,role`,
      ),
    ).toEqual([
      { entity_id: 'ent_alphagrowth', role: 'administrator', n: 1 },
      { entity_id: 'ent_amaru', role: 'recipient', n: 3 },
      { entity_id: 'ent_cardano_builder_dao', role: 'administrator', n: 2 },
      { entity_id: 'ent_intersect', role: 'administrator', n: 73 },
      { entity_id: 'ent_intersect', role: 'recipient', n: 5 },
    ]);
    await expect(
      db.query(
        `UPDATE entity_governance_actions SET role='vendor' WHERE entity_id='ent_amaru'`,
      ),
    ).rejects.toThrow(/check/);
  });
  it('lists each tie with its role and marks a payout shared by two entities (#499)', async () => {
    const [page] = await db.query<
      Array<{
        total: string;
        data: Array<{ id: string; role: string; shared: boolean }>;
      }>
    >(ENTITY_ACTIONS_SQL, ['ent_intersect', 'mainnet', 100, 0]);
    const roles = page.data.map((tie) => tie.role);
    expect(page.data.filter((tie) => tie.shared)).toEqual([]);
    expect(Number(page.total)).toBe(78);
    expect(roles.filter((role) => role === 'recipient')).toHaveLength(5);
    expect(roles.filter((role) => role === 'administrator')).toHaveLength(73);

    // One connection, so the edit below is seen and then rolled back.
    const r = db.createQueryRunner();
    await r.connect();
    await r.startTransaction();
    try {
      await r.query(
        `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
        VALUES('ent_intersect','mainnet',$1,'public_record','2026-12-21','fixture'),
          ('ent_amaru','mainnet',$1,'public_record','2026-12-21','fixture')`,
        [`${'e'.repeat(64)}#0`],
      );
      const [shared] = await r.query(ENTITY_ACTIONS_SQL, [
        'ent_intersect',
        'mainnet',
        100,
        0,
      ]);
      expect(
        shared.data
          .filter((tie: { shared: boolean }) => tie.shared)
          .map((tie: { id: string }) => tie.id),
      ).toEqual([`${'e'.repeat(64)}#0`]);
    } finally {
      await r.rollbackTransaction();
      await r.release();
    }
  });
  it('loads four canonical entities, sourced details, groups and one initial Record each', async () => {
    expect(
      await db.query('SELECT slug,status FROM entities ORDER BY slug'),
    ).toEqual([
      { slug: 'alphagrowth', status: 'unclaimed' },
      { slug: 'amaru', status: 'unclaimed' },
      { slug: 'cardano-builder-dao', status: 'unclaimed' },
      { slug: 'intersect', status: 'unclaimed' },
    ]);
    for (const entity of initial.entities) {
      expect(
        await db.query(
          `SELECT field,value,source,recorded_on::text AS "recordedOn",evidence
          FROM entity_details WHERE entity_id=$1 ORDER BY field`,
          [entity.id],
        ),
      ).toEqual(
        [...entity.details].sort((a, b) => a.field.localeCompare(b.field)),
      );
      expect(
        await db.query(
          `SELECT network,action_ref AS "actionRef",basis,recorded_on::text AS "recordedOn",evidence
          FROM entity_governance_actions WHERE entity_id=$1 ORDER BY action_ref`,
          [entity.id],
        ),
      ).toEqual(
        [...entity.actions].sort((a, b) =>
          a.actionRef.localeCompare(b.actionRef),
        ),
      );
    }
    expect(
      await db.query('SELECT count(*)::int AS n FROM entity_groups'),
    ).toEqual([{ n: 4 }]);
    expect(
      await db.query(
        "SELECT count(*)::int AS n FROM entity_records WHERE change='Built from the public record' AND author='Public record'",
      ),
    ).toEqual([{ n: 4 }]);
    expect(
      await db.query(
        "SELECT count(*)::int AS n FROM entity_details WHERE field='logo' AND source='public_record' AND isfinite(recorded_on)",
      ),
    ).toEqual([{ n: 4 }]);
  });
  it('renames without changing identity or slug; prevents reassignment and slug collisions', async () => {
    await db.query(
      `UPDATE entity_details SET value='"Renamed Intersect"'::jsonb WHERE entity_id='ent_intersect' AND field='name'`,
    );
    expect(
      await db.query("SELECT slug FROM entities WHERE id='ent_intersect'"),
    ).toEqual([{ slug: 'intersect' }]);
    await expect(
      db.query("UPDATE entities SET slug='new-name' WHERE id='ent_intersect'"),
    ).rejects.toThrow();
    await expect(
      db.query(
        "INSERT INTO entities(id,slug,kind) VALUES('ent_duplicate','intersect','organisation')",
      ),
    ).rejects.toThrow();
    await db.transaction(async (m) => {
      await m.query(
        "INSERT INTO entity_slugs(slug,entity_id) VALUES('old-intersect','ent_intersect')",
      );
    });
    await expect(
      db.query(
        "INSERT INTO entities(id,slug,kind) VALUES('ent_collision','old-intersect','organisation')",
      ),
    ).rejects.toThrow();
  });
  it('derives all statuses from claim/link facts, never from proof age', async () => {
    await db.query(
      "UPDATE entities SET approved_claim_count=2,active_wallet_link_count=0 WHERE id='ent_amaru'",
    );
    expect(
      await db.query("SELECT status FROM entities WHERE id='ent_amaru'"),
    ).toEqual([{ status: 'claimed' }]);
    await db.query(
      "UPDATE entities SET active_wallet_link_count=1 WHERE id='ent_amaru'",
    );
    expect(
      await db.query("SELECT status FROM entities WHERE id='ent_amaru'"),
    ).toEqual([{ status: 'claimed_wallet_linked' }]);
    await db.query(
      "UPDATE entities SET approved_claim_count=0 WHERE id='ent_amaru'",
    );
    expect(
      await db.query("SELECT status FROM entities WHERE id='ent_amaru'"),
    ).toEqual([{ status: 'unclaimed' }]);
    await expect(
      db.query("UPDATE entities SET status='claimed' WHERE id='ent_amaru'"),
    ).rejects.toThrow();
    await expect(
      db.query(
        "UPDATE entities SET approved_claim_count=-1 WHERE id='ent_amaru'",
      ),
    ).rejects.toThrow();
  });
  it('refuses edits, deletes, truncation and invalid authors on the public Record', async () => {
    await expect(
      db.query("UPDATE entity_records SET change='hidden'"),
    ).rejects.toThrow(/append.only/i);
    await expect(db.query('DELETE FROM entity_records')).rejects.toThrow(
      /append.only/i,
    );
    await expect(db.query('TRUNCATE entity_records')).rejects.toThrow(
      /append.only/i,
    );
    await expect(
      db.query(
        "INSERT INTO entity_records(entity_id,change,author) VALUES('ent_intersect','Change','Someone')",
      ),
    ).rejects.toThrow();
  });
  it('enforces finite detail provenance and rejects unsupported kinds at the database', async () => {
    await expect(
      db.query(
        "INSERT INTO entities(id,slug,kind) VALUES('ent_bad','bad','business')",
      ),
    ).rejects.toThrow();
    for (const date of [null, 'infinity', '-infinity']) {
      await expect(
        db.query(
          "UPDATE entity_details SET recorded_on=$1 WHERE entity_id='ent_intersect' AND field='website'",
          [date],
        ),
      ).rejects.toThrow();
    }
    await expect(
      db.query(
        "UPDATE entity_details SET source='invented' WHERE entity_id='ent_intersect' AND field='website'",
      ),
    ).rejects.toThrow();
  });
  it('requires basis and finite date on both tie types and isolates network/source identities', async () => {
    const ref = `${'a'.repeat(64)}#0`;
    for (const table of ['entity_governance_actions', 'entity_proposals']) {
      const target =
        table === 'entity_proposals' ? 'proposal_id' : 'action_ref';
      const sourceColumn =
        table === 'entity_proposals' ? ',proposal_source' : '';
      const sourceValue = table === 'entity_proposals' ? ",'govtool'" : '';
      for (const [basis, date] of [
        [null, '2026-11-19'],
        ['public_record', null],
        ['public_record', 'infinity'],
        ['guessed', '2026-11-19'],
      ]) {
        await expect(
          db.query(
            `INSERT INTO ${table}(entity_id,network,${target}${sourceColumn},basis,recorded_on,evidence) VALUES('ent_intersect','mainnet',$1${sourceValue},$2,$3,'research')`,
            [ref, basis, date],
          ),
        ).rejects.toThrow();
      }
      for (const network of ['mainnet', 'preview'])
        await db.query(
          `INSERT INTO ${table}(entity_id,network,${target}${sourceColumn},basis,recorded_on,evidence) VALUES('ent_intersect',$1,$2${sourceValue},'public_record','2026-11-19','research')`,
          [network, ref],
        );
    }
    await db.query(
      "INSERT INTO entity_dreps(entity_id,network,drep_id) VALUES('ent_intersect','preview','drep_reference')",
    );
    await expect(
      db.query(
        "INSERT INTO entity_groups(entity_id,group_slug) VALUES('ent_intersect','unknown-group')",
      ),
    ).rejects.toThrow();
  });
  it('recognises the migration import and never overwrites later human details', async () => {
    expect(await seedEntityCatalogue(db, initial)).toEqual({
      created: 0,
      tiesAdded: 0,
    });
    const later = { ...initial, version: 'entities-followup' };
    expect(await seedEntityCatalogue(db, later)).toEqual({
      created: 0,
      tiesAdded: 0,
    });
    expect(
      await db.query(
        "SELECT value FROM entity_details WHERE entity_id='ent_intersect' AND field='name'",
      ),
    ).toEqual([{ value: 'Renamed Intersect' }]);
    expect(
      await db.query('SELECT count(*)::int AS n FROM entity_records'),
    ).toEqual([{ n: 4 }]);
    const changed = structuredClone(initial);
    changed.entities[0].details[0].value = 'Different data';
    await expect(seedEntityCatalogue(db, changed)).rejects.toThrow(
      /different content/,
    );
    expect(
      await db.query('SELECT checksum FROM entity_imports WHERE version=$1', [
        initial.version,
      ]),
    ).toEqual([{ checksum: entityCatalogueChecksum(initial) }]);
  });
  it('imports all pair types in one transaction, serialises repeats and needs no logo', async () => {
    const e = structuredClone(initial.entities[0]);
    e.id = 'ent_fifth';
    e.slug = 'fifth';
    e.details = e.details.filter((d) => d.field !== 'logo');
    (e.actions[0] as { role?: string }).role = 'administrator';
    e.details[0].value = 'Fifth entity';
    const c = {
      version: 'fifth-import',
      entities: [
        {
          ...e,
          proposals: [
            {
              network: 'preview',
              proposalSource: 'govtool',
              proposalId: 'opaque:12',
              basis: 'public_record',
              recordedOn: '2026-11-19',
              evidence: 'fixture',
            },
            {
              network: 'preview',
              proposalSource: 'catalyst',
              proposalId: 'opaque:12',
              basis: 'public_record',
              recordedOn: '2026-11-19',
              evidence: 'fixture',
            },
          ],
          dreps: [{ network: 'preview', drepId: 'drep_fixture' }],
        },
      ],
    };
    const results = await Promise.all([
      seedEntityCatalogue(db, c),
      seedEntityCatalogue(db, c),
    ]);
    expect(results.map((r) => r.created).sort()).toEqual([0, 1]);
    expect(await seedEntityCatalogue(db, c)).toEqual({
      created: 0,
      tiesAdded: 0,
    });
    expect(
      await db.query(
        "SELECT count(*)::int AS n FROM entity_records WHERE entity_id='ent_fifth'",
      ),
    ).toEqual([{ n: 1 }]);
    expect(
      await db.query(
        "SELECT count(*)::int AS n FROM entity_governance_actions WHERE entity_id='ent_fifth'",
      ),
    ).toEqual([{ n: 78 }]);
    expect(
      await db.query(
        "SELECT role,count(*)::int AS n FROM entity_governance_actions WHERE entity_id='ent_fifth' GROUP BY role ORDER BY role",
      ),
    ).toEqual([
      { role: 'administrator', n: 1 },
      { role: 'recipient', n: 77 },
    ]);
    expect(
      await db.query(
        "SELECT count(*)::int AS n FROM entity_proposals WHERE entity_id='ent_fifth'",
      ),
    ).toEqual([{ n: 2 }]);
    expect(
      await db.query(
        "SELECT count(*)::int AS n FROM entity_dreps WHERE entity_id='ent_fifth'",
      ),
    ).toEqual([{ n: 1 }]);
    expect(
      await db.query(
        "SELECT count(*)::int AS n FROM entity_details WHERE entity_id='ent_fifth' AND field='logo'",
      ),
    ).toEqual([{ n: 0 }]);
  });
  it('rolls back the entire import on a missing group, including earlier entities and records', async () => {
    const e = structuredClone(initial.entities[0]);
    e.id = 'ent_rollback';
    e.slug = 'rollback';
    e.details = e.details.filter((d) => d.field !== 'logo');
    const second = {
      ...e,
      id: 'ent_broken',
      slug: 'broken',
      groups: ['unknown-group'],
    };
    await expect(
      seedEntityCatalogue(db, {
        version: 'broken-import',
        entities: [e, second],
      }),
    ).rejects.toThrow();
    expect(
      await db.query(
        "SELECT id FROM entities WHERE id IN ('ent_rollback','ent_broken')",
      ),
    ).toEqual([]);
    expect(
      await db.query(
        "SELECT version FROM entity_imports WHERE version='broken-import'",
      ),
    ).toEqual([]);
    expect(
      await db.query(
        "SELECT id FROM entity_records WHERE entity_id='ent_rollback'",
      ),
    ).toEqual([]);
  });
  it('keeps canonical and redirect slugs in one namespace, with immutable targets', async () => {
    await expect(
      db.query(
        "UPDATE entity_slugs SET entity_id='ent_amaru' WHERE slug='old-intersect'",
      ),
    ).rejects.toThrow(/append.only/i);
    await expect(
      db.query(
        "INSERT INTO entity_slugs(slug,entity_id) VALUES('intersect','ent_amaru')",
      ),
    ).rejects.toThrow();
    await expect(
      db.query(
        "UPDATE entities SET id='ent_reassigned' WHERE id='ent_intersect'",
      ),
    ).rejects.toThrow();
  });
  it('append-only repository shares the writer transaction and accepts only public actor labels', async () => {
    const before: unknown = await db.query(
      'SELECT count(*)::int AS n FROM entity_records',
    );
    await expect(
      db.transaction(async (manager) => {
        await new EntityRecordsRepository(manager).append({
          entityId: 'ent_intersect',
          change: 'An atomic change',
          author: 'Lido Nation',
        });
        throw new Error('Cancel change');
      }),
    ).rejects.toThrow('Cancel change');
    expect(
      await db.query('SELECT count(*)::int AS n FROM entity_records'),
    ).toEqual(before);
    const result = await new EntityRecordsRepository(db.manager).append({
      entityId: 'ent_intersect',
      change: 'A public change',
      author: 'The entity',
    });
    expect(result.id).toMatch(/^[0-9]+$/);
    expect(
      await db.query('SELECT author FROM entity_records WHERE id=$1', [
        result.id,
      ]),
    ).toEqual([{ author: 'The entity' }]);
  });
  it('accepts all seven kinds and refuses an unreserved canonical slug at commit', async () => {
    for (const kind of [
      'organisation',
      'company',
      'open_source_project',
      'dao',
      'member_based_organisation',
      'community_group',
      'person',
    ]) {
      await db.transaction(async (m) => {
        const slug = kind.replaceAll('_', '-');
        await m.query('INSERT INTO entities(id,slug,kind) VALUES($1,$2,$3)', [
          `ent_kind_${kind}`,
          slug,
          kind,
        ]);
        await m.query(
          'INSERT INTO entity_slugs(slug,entity_id) VALUES($1,$2)',
          [slug, `ent_kind_${kind}`],
        );
      });
    }
    await expect(
      db.transaction(async (m) => {
        await m.query(
          "INSERT INTO entities(id,slug,kind) VALUES('ent_orphan','orphan','person')",
        );
      }),
    ).rejects.toThrow();
  });
  it('adds missing ties to an existing entity once, never touching its details or Record', async () => {
    const records = (): Promise<unknown> =>
      db.query('SELECT count(*)::int AS n FROM entity_records');
    const before = await records();
    const c = structuredClone(initial);
    c.version = 'ties-followup';
    c.entities[0].proposals = [
      {
        network: 'mainnet',
        proposalSource: 'intersect',
        proposalId: 'tie-followup',
        basis: 'public_record',
        recordedOn: '2026-12-21',
        evidence: 'fixture',
      },
    ] as never;
    expect(await seedEntityCatalogue(db, c)).toEqual({
      created: 0,
      tiesAdded: 1,
    });
    expect(
      await db.query(
        "SELECT network,proposal_source FROM entity_proposals WHERE entity_id='ent_intersect' AND proposal_id='tie-followup'",
      ),
    ).toEqual([{ network: 'mainnet', proposal_source: 'intersect' }]);
    expect(
      await db.query(
        "SELECT value FROM entity_details WHERE entity_id='ent_intersect' AND field='name'",
      ),
    ).toEqual([{ value: 'Renamed Intersect' }]);
    expect(await records()).toEqual(before);
    expect(await seedEntityCatalogue(db, c)).toEqual({
      created: 0,
      tiesAdded: 0,
    });
  });
  it('the v2 migration creates the verified entities, ties them, and is a no-op when repeated', async () => {
    const count = async (sql: string) =>
      (await db.query<Array<{ n: number }>>(sql))[0].n;
    const entities = await count('SELECT count(*)::int AS n FROM entities');
    const run = () => runInTransaction(new EntityCatalogueV21797001110000());
    await run();
    expect(await count('SELECT count(*)::int AS n FROM entities')).toBe(
      entities + 100,
    );
    await run();
    expect(await count('SELECT count(*)::int AS n FROM entities')).toBe(
      entities + 100,
    );
    expect(
      await db.query(
        "SELECT proposal_id FROM entity_proposals WHERE entity_id='ent_lido_nation' ORDER BY proposal_id",
      ),
    ).toEqual([
      { proposal_id: '69fbc8dd85ddd26899aaf207' },
      { proposal_id: 'intersect-grants-2024-lidonation' },
      { proposal_id: 'intersect-grants-2024-lidonation-2' },
    ]);
    expect(
      await count(
        "SELECT count(*)::int AS n FROM entity_proposals WHERE entity_id='ent_intersect' AND proposal_source='intersect'",
      ),
    ).toBeGreaterThan(1);
    expect(
      await db.query(
        "SELECT value FROM entity_details WHERE entity_id='ent_intersect' AND field='name'",
      ),
    ).toEqual([{ value: 'Renamed Intersect' }]);
  });
  it('the v3 migration adds the 24 INDEX:80 projects after v2 and is a no-op when repeated', async () => {
    const count = async () =>
      (
        await db.query<Array<{ n: number }>>(
          'SELECT count(*)::int AS n FROM entities',
        )
      )[0].n;
    // v3 repeats v2, so apply v2 first: the count then measures only v3's additions.
    await runInTransaction(new EntityCatalogueV21797001110000());
    const before = await count();
    const run = () => runInTransaction(new EntityCatalogueV31797001111000());
    await run();
    expect(await count()).toBe(before + 24);
    await run();
    expect(await count()).toBe(before + 24);
  });
  it('the logo migration adds catalogue logos only where an entity has none, and is a no-op when repeated', async () => {
    const logo = async (id: string) =>
      (
        await db.query<Array<{ value: { light: string } }>>(
          "SELECT value FROM entity_details WHERE entity_id=$1 AND field='logo'",
          [id],
        )
      )[0]?.value.light ?? null;
    const records = async (id: string) =>
      (
        await db.query<Array<{ n: number }>>(
          'SELECT count(*)::int AS n FROM entity_records WHERE entity_id=$1',
          [id],
        )
      )[0].n;
    const own = {
      light: '/images/funding-groups/emurgo-own.png',
      dark: '/images/funding-groups/emurgo-own.png',
      icon: null,
      sources: ['https://emurgo.io/'],
      fetchedAt: '2026-12-22',
      permission: 'Approved by the entity.',
      lightTreatment: 'Uploaded by the entity',
      darkTreatment: 'Uploaded by the entity',
    };
    // Production imported these entities before their catalogue logos were committed.
    await db.query(
      "DELETE FROM entity_details WHERE entity_id='ent_adalink' AND field='logo'",
    );
    await db.query(
      "UPDATE entity_details SET value=$1::jsonb WHERE entity_id='ent_emurgo' AND field='logo'",
      [JSON.stringify(own)],
    );
    const adalinkRecords = await records('ent_adalink');
    const emurgoRecords = await records('ent_emurgo');
    const run = () => runInTransaction(new EntityCatalogueLogos1797001112000());
    await run();
    expect(await logo('ent_adalink')).toBe(
      '/images/funding-groups/adalink-0.png',
    );
    expect(await records('ent_adalink')).toBe(adalinkRecords + 1);
    expect(await logo('ent_emurgo')).toBe(own.light);
    expect(await records('ent_emurgo')).toBe(emurgoRecords);
    await run();
    expect(await records('ent_adalink')).toBe(adalinkRecords + 1);
  });
  it('keeps existing DRep links with dated evidence, one entity to a DRep, and imports the published ones once', async () => {
    const links = new EntityDRepLinks1798200838000();
    await runInTransaction(links);
    const lido = await db.query<{ drep_id: string }[]>(
      `SELECT drep_id,basis,recorded_on::text,length(evidence)>0 AS evidenced
      FROM entity_dreps WHERE entity_id='ent_lido_nation'`,
    );
    expect(lido).toEqual([
      {
        drep_id: expect.stringMatching(/^drep1/),
        basis: 'public_record',
        recorded_on: '2026-12-21',
        evidenced: true,
      },
    ]);
    const insert = (entity: string, evidence: string | null) =>
      db.query(
        `INSERT INTO entity_dreps(entity_id,network,drep_id,basis,recorded_on,evidence)
        VALUES($1,'mainnet',$2,'lido_nation','2026-12-24',$3)`,
        [entity, `${lido[0].drep_id}${evidence ? '' : 'x'}`, evidence],
      );
    await expect(insert('ent_amaru', 'Their site')).rejects.toThrow(/unique/);
    await expect(insert('ent_amaru', null)).rejects.toThrow(/null/);

    const run = () => runInTransaction(new EntityDRepCatalogue1798200839000());
    const count = async () =>
      (
        await db.query<{ n: number }[]>(
          'SELECT count(*)::int AS n FROM entity_dreps',
        )
      )[0].n;
    const before = await count();
    await run();
    await run();
    expect(await count()).toBe(before + 3);
    const foundation =
      'drep1ydpfkyjxzeqvalf6fgvj7lznrk8kcmfnvy9hyl6gr6ez6wgsjaelx';
    expect(await readDRepEntity(db, 'mainnet', foundation)).toEqual({
      slug: 'cardano-foundation',
      name: 'Cardano Foundation',
      kind: 'organisation',
    });
    // It is a script DRep, and the DRep page asks for it in the CIP-105 spelling.
    expect(
      await readDRepEntity(
        db,
        'mainnet',
        'drep_script1g2d3y3skgr806wj2ryhhc5ca3akx6vmppde87jq7kgknj5wf0ec',
      ),
    ).toMatchObject({ slug: 'cardano-foundation' });
    expect(await readDRepEntity(db, 'preview', foundation)).toBeNull();
    const r = db.createQueryRunner();
    try {
      await links.down(r);
    } finally {
      await r.release();
    }
  });
  it('gives the Orion Fund action to Draper Dragon and leaves the Cardano Foundation as its administrator', async () => {
    const action =
      '8807e3cee3be5647742c329c1dea242f0c1c29b8ad050e15169e3b0302fcbfd6#0';
    const ties = () =>
      db.query(
        `SELECT entity_id,role FROM entity_governance_actions
        WHERE network='mainnet' AND action_ref=$1 ORDER BY entity_id`,
        [action],
      );
    const others = () =>
      db.query(
        `SELECT action_ref,role,basis FROM entity_governance_actions
        WHERE entity_id='ent_cardano_foundation' AND action_ref<>$1 ORDER BY action_ref`,
        [action],
      );
    await runInTransaction(new EntityCatalogueV31797001111000());
    expect((await readActionEntity(db, 'mainnet', action))?.slug).toBe(
      'cardano-foundation',
    );
    const before = await others();

    for (let run = 0; run < 2; run++) {
      await runInTransaction(new OrionFundEntity1798570800000());
      expect(await ties()).toEqual([
        { entity_id: 'ent_cardano_foundation', role: 'administrator' },
        { entity_id: 'ent_draper_dragon', role: 'recipient' },
      ]);
    }
    expect(await readActionEntity(db, 'mainnet', action)).toMatchObject({
      slug: 'draper-dragon',
      name: 'Draper Dragon',
      tie: { basis: 'public_record', recordedOn: '2026-12-29' },
    });
    expect(await others()).toEqual(before);

    const logo = '/images/funding-groups/draper-dragon-0.png';
    for (let run = 0; run < 2; run++) {
      await runInTransaction(new DraperDragonLogo1798574400000());
      expect(
        await db.query(
          `SELECT value->>'light' AS light,value->>'dark' AS dark FROM entity_details
          WHERE entity_id='ent_draper_dragon' AND field='logo'`,
        ),
      ).toEqual([{ light: logo, dark: logo }]);
    }
    expect(existsSync(`../frontend/public${logo}`)).toBe(true);
  });
  it('reverts only its objects, restoring the pre-existing funding registry', async () => {
    const before: unknown = await db.query(
      'SELECT count(*)::int AS n FROM funding_cycle_actions',
    );
    const r = db.createQueryRunner();
    await r.connect();
    try {
      await tieRoles.down(r);
      await migration.down(r);
    } finally {
      await r.release();
    }
    expect(
      await db.query('SELECT count(*)::int AS n FROM funding_cycle_actions'),
    ).toEqual(before);
    expect(
      await db.query(
        `SELECT relname,relkind FROM pg_class WHERE relnamespace=$1::regnamespace ORDER BY relname`,
        [schema],
      ),
    ).toEqual(originalRelations);
    expect(
      await db.query(
        `SELECT proname FROM pg_proc WHERE pronamespace=$1::regnamespace ORDER BY proname`,
        [schema],
      ),
    ).toEqual(originalFunctions);

    expect(
      await db.query(
        "SELECT tablename FROM pg_tables WHERE schemaname=$1 AND (tablename='entities' OR tablename LIKE 'entity_%')",
        [schema],
      ),
    ).toEqual([]);
    expect(
      await db.query('SELECT count(*)::int AS n FROM funding_groups'),
    ).toEqual([{ n: 4 }]);
  });
});
