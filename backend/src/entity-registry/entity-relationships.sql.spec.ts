import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityTieRoles1797001008000 } from '../migrations/1797001008000-EntityTieRoles';
import { EntityCatalogueV31797001111000 } from '../migrations/1797001111000-EntityCatalogueV3';
import { EntityRelationships1798711200000 } from '../migrations/1798711200000-EntityRelationships';
import { EntityPeople1798711300000 } from '../migrations/1798711300000-EntityPeople';
import { isolated as inRollback, mergeNetwork } from './entity-network.fixture';
import {
  seedEntityCatalogueWith,
  validateEntityCatalogue,
} from './entity-registry.seed';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

const sourced = {
  basis: 'public_record',
  recordedOn: '2026-12-31',
  evidence: 'Named in https://example.test/portfolio',
};
const link = (kind: string, of: string, more: object = {}) => ({
  kind,
  of: `ent_${of}`,
  ...sourced,
  ...more,
});
const entity = (name: string, relationships?: object[]) => ({
  id: `ent_${name}`,
  slug: name,
  kind: 'company',
  details: [
    {
      field: 'name',
      value: name,
      source: 'public_record',
      recordedOn: '2026-12-31',
      evidence: 'Fixture',
    },
  ],
  actions: [],
  proposals: [],
  groups: [],
  dreps: [],
  ...(relationships ? { relationships } : {}),
});
const catalogue = (...entities: object[]) => ({
  version: randomUUID(),
  entities,
});

describe('relationships in a catalogue', () => {
  const refuses = (relationship: object, message: RegExp) =>
    expect(() =>
      validateEntityCatalogue(catalogue(entity('fund', [relationship]))),
    ).toThrow(message);

  it('needs a source that can be opened', () => {
    refuses(link('investor', 'acme', { evidence: undefined }), /evidence/);
    refuses(link('investor', 'acme', { evidence: 'We know' }), /web address/);
  });

  it('refuses another kind, an entity related to itself and dates in the wrong order', () => {
    refuses(link('friend', 'acme'), /kind/);
    refuses(link('parent', 'fund'), /itself/);
    refuses(
      link('member', 'acme', {
        startedOn: '2026-02-01',
        endedOn: '2026-01-01',
      }),
      /ends before it starts/,
    );
  });

  it('refuses an entity at an address that the API uses itself (#918)', () => {
    expect(() => validateEntityCatalogue(catalogue(entity('network')))).toThrow(
      /network is an address of the site/,
    );
  });

  it('refuses one pair and kind twice, in either direction', () => {
    expect(() =>
      validateEntityCatalogue(
        catalogue(
          entity('fund', [link('investor', 'acme')]),
          entity('acme', [link('investor', 'fund')]),
        ),
      ),
    ).toThrow(/Duplicate relationship/);
  });
});

describe.skipIf(!url)('entity relationships (PostgreSQL)', () => {
  const schema = `relations_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource, db: DataSource;

  const isolated = (run: (m: EntityManager) => Promise<void>) =>
    inRollback(db, run);
  const load = (m: EntityManager, ...entities: object[]) =>
    seedEntityCatalogueWith(m, catalogue(...entities));
  const stored = (m: EntityManager) =>
    m.query<object[]>(
      `SELECT entity_id AS "from",kind,of_entity_id AS "of" FROM entity_relationships ORDER BY 1,2,3`,
    );
  const insert = (m: EntityManager, from: string, kind: string, of: string) =>
    m.query(
      `INSERT INTO entity_relationships(entity_id,kind,of_entity_id,basis,recorded_on,evidence)
      VALUES($1,$2,$3,'public_record','2026-12-31','https://example.test/')`,
      [from, kind, of],
    );

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    await db.transaction(async (m) => {
      for (const migration of [
        FundingGroups1796175000000,
        EntityRegistry1796400000000,
        EntityMerges1796425500000,
        EntityTieRoles1797001008000,
        EntityCatalogueV31797001111000,
        EntityRelationships1798711200000,
        EntityPeople1798711300000,
      ])
        await new migration().up(m.queryRunner);
      await load(m, entity('fund'), entity('acme'), entity('beta'));
    });
  }, 30_000);
  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('stores who is what of whom, with dates and source, and loading it again changes nothing', () =>
    isolated(async (m) => {
      const file = [
        // The company the fund backs comes later in the same file.
        entity('fund', [
          link('investor', 'newco', { startedOn: '2026-03-01' }),
          link('parent', 'newco'),
        ]),
        entity('newco'),
      ];
      expect(await load(m, ...file)).toEqual({ created: 1, tiesAdded: 2 });
      expect(
        await m.query(
          `SELECT entity_id,kind,of_entity_id,started_on::text,ended_on,basis,recorded_on::text,evidence
          FROM entity_relationships WHERE kind='investor'`,
        ),
      ).toEqual([
        {
          entity_id: 'ent_fund',
          kind: 'investor',
          of_entity_id: 'ent_newco',
          started_on: '2026-03-01',
          ended_on: null,
          basis: 'public_record',
          recorded_on: '2026-12-31',
          evidence: sourced.evidence,
        },
      ]);
      expect(await load(m, ...file)).toEqual({ created: 0, tiesAdded: 0 });
      expect(await stored(m)).toHaveLength(2);
    }));

  it.each([
    ['without a source', `'ent_fund','investor','ent_acme',' '`],
    [
      'whose source has no address',
      `'ent_fund','investor','ent_acme','A talk'`,
    ],
    [
      'of an entity to itself',
      `'ent_fund','investor','ent_fund','https://a.test'`,
    ],
    ['of an unknown kind', `'ent_fund','friend','ent_acme','https://a.test'`],
  ])('the database refuses a relationship %s', (_, values) =>
    isolated((m) =>
      expect(
        m.query(
          `INSERT INTO entity_relationships(entity_id,kind,of_entity_id,evidence,basis,recorded_on)
          VALUES(${values},'public_record','2026-12-31')`,
        ),
      ).rejects.toThrow(/check constraint/),
    ),
  );

  it.each(['investor', 'subcontractor', 'parent', 'member'])(
    'the database refuses the same %s pair the other way round',
    (kind) =>
      isolated(async (m) => {
        await insert(m, 'ent_fund', kind, 'ent_acme');
        await expect(insert(m, 'ent_acme', kind, 'ent_fund')).rejects.toThrow(
          /unique constraint/,
        );
      }),
  );

  it('stops an import that turns a stored relationship round or names an unknown entity', async () => {
    await isolated(async (m) => {
      await load(m, entity('fund', [link('parent', 'acme')]));
      await expect(
        load(m, entity('acme', [link('parent', 'fund')])),
      ).rejects.toThrow(/ent_acme parent of ent_fund.*other way round/);
    });
    await isolated((m) =>
      expect(
        load(m, entity('fund', [link('parent', 'nobody')])),
      ).rejects.toThrow(/unknown entity ent_nobody/),
    );
  });

  it('a merge moves relationships of both directions and keeps each once', () =>
    isolated(async (m) => {
      await insert(m, 'ent_fund', 'investor', 'ent_acme');
      await insert(m, 'ent_fund', 'investor', 'ent_beta');
      await insert(m, 'ent_acme', 'subcontractor', 'ent_fund');
      // Between the two entries: nothing is related to itself after the merge.
      await insert(m, 'ent_acme', 'member', 'ent_beta');
      await mergeNetwork(m, 'ent_acme', 'ent_beta');
      const after = [
        { from: 'ent_beta', kind: 'subcontractor', of: 'ent_fund' },
        { from: 'ent_fund', kind: 'investor', of: 'ent_beta' },
      ];
      expect(await stored(m)).toEqual(after);

      // A later file still names the entry that went.
      await load(
        m,
        entity('acme', [link('member', 'beta'), link('parent', 'fund')]),
        entity('fund', [link('investor', 'acme')]),
      );
      expect(await stored(m)).toEqual([
        { from: 'ent_beta', kind: 'parent', of: 'ent_fund' },
        ...after,
      ]);
      await expect(insert(m, 'ent_fund', 'member', 'ent_acme')).rejects.toThrow(
        /merged/,
      );
    }));

  it('a merge that would turn a relationship round keeps the one of the entry that stays', () =>
    isolated(async (m) => {
      await insert(m, 'ent_fund', 'investor', 'ent_acme');
      await insert(m, 'ent_beta', 'investor', 'ent_fund');
      await mergeNetwork(m, 'ent_acme', 'ent_beta');
      expect(await stored(m)).toEqual([
        { from: 'ent_beta', kind: 'investor', of: 'ent_fund' },
      ]);
    }));

  it('reverts and runs again on the catalogue, leaving the rest as it was', () =>
    isolated(async (m) => {
      const names = () =>
        m.query<object[]>(
          `SELECT relname AS name FROM pg_class WHERE relnamespace=$1::regnamespace
          UNION ALL SELECT proname FROM pg_proc WHERE pronamespace=$1::regnamespace ORDER BY 1`,
          [schema],
        );
      const before = await names();
      const migration = new EntityRelationships1798711200000();
      await migration.down(m.queryRunner);
      expect(
        before.length - (await names()).length,
        'the table, its indexes and its function',
      ).toBe(5);
      await migration.up(m.queryRunner);
      expect(await names()).toEqual(before);
    }));
});
