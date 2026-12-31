import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityRelationships1798711200000 } from '../migrations/1798711200000-EntityRelationships';
import { EntityPeople1798711300000 } from '../migrations/1798711300000-EntityPeople';
import { isolated as inRollback, mergeNetwork } from './entity-network.fixture';
import {
  parsePeople,
  removePerson,
  seedPeople,
  validatePeople,
} from './entity-people.seed';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

// Every name is invented: no real person may be named in this repository.
const ADA = 'per_00000000000000a1';
const BO = 'per_00000000000000b2';
const sourced = {
  basis: 'public_record',
  recordedOn: '2026-12-31',
  evidence: 'Named in https://example.test/team',
};
const role = (entity: string, kind: string, more: object = {}) => ({
  entityId: `ent_${entity}`,
  kind,
  ...sourced,
  ...more,
});
const person = (id: string, slug: string, more: object = {}) => ({
  id,
  slug,
  name: `Invented ${slug}`,
  roles: [role('acme', 'founder')],
  ...more,
});

describe('a file of people', () => {
  const refuses = (more: object, message: RegExp) =>
    expect(() =>
      validatePeople({ people: [person(ADA, 'ada', more)] }),
    ).toThrow(message);

  it('needs a role, and a source that can be opened for each', () => {
    refuses({ roles: [] }, /roles/);
    refuses(
      { roles: [role('acme', 'founder', { evidence: 'We know' })] },
      /web address/,
    );
    refuses({ roles: [role('acme', 'adviser')] }, /kind/);
    refuses(
      {
        roles: [
          role('acme', 'founder', {
            startedOn: '2026-02-01',
            endedOn: '2026-01-01',
          }),
        ],
      },
      /ends before it starts/,
    );
  });

  it.each(['email', 'address', 'birthDate', 'photo'])(
    'refuses the field %s',
    (field) => refuses({ [field]: 'x' }, /Unrecognized key/),
  );

  it('refuses an email address in any text, but not a profile address with an @', () => {
    const email = /email address/;
    refuses({ name: 'ada@example.test' }, email);
    refuses(
      {
        roles: [
          role('acme', 'founder', {
            evidence: 'https://a.test, ada@example.test',
          }),
        ],
      },
      email,
    );
    refuses(
      { links: [{ url: 'https://a.test/?to=ada@example.test', ...sourced }] },
      email,
    );
    refuses(
      { links: [{ url: 'https://a.test/?to=ada%40example.test', ...sourced }] },
      email,
    );
    refuses({ name: 'andré@example.test' }, email);
    refuses({ name: 'ada@exämple.test' }, email);
    refuses({ links: [{ url: 'mailto:ada@example.test', ...sourced }] }, /URL/);
    const links = [{ url: 'https://medium.com/@ada.invented', ...sourced }];
    expect(
      validatePeople({ people: [person(ADA, 'ada', { links })] }).people[0]
        .links,
    ).toEqual(links);
  });

  it('refuses a link with a space, as the database does', () =>
    refuses({ links: [{ url: 'https://a.test/a b', ...sourced }] }, /space/));

  it('never repeats the text of a file that is not valid JSON', () =>
    expect(() => parsePeople('{"name":"Ada Invented","slug":ada}')).toThrow(
      /^The people file is not valid JSON$/,
    ));

  it('refuses an id that could carry a name, and one id, address, entity or role twice', () => {
    refuses({ id: 'per_ada_invented' }, /id/);
    const twice = (...people: object[]) =>
      expect(() => validatePeople({ people })).toThrow(/Duplicate/);
    twice(person(ADA, 'ada'), person(ADA, 'bo'));
    twice(person(ADA, 'ada'), person(BO, 'ada'));
    twice(
      person(ADA, 'ada', { entityId: 'ent_solo' }),
      person(BO, 'bo', { entityId: 'ent_solo' }),
    );
    twice(
      person(ADA, 'ada', {
        roles: [role('acme', 'founder'), role('acme', 'founder')],
      }),
    );
  });
});

describe.skipIf(!url)('people and their roles (PostgreSQL)', () => {
  const schema = `people_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource, db: DataSource;

  const isolated = (run: (m: EntityManager) => Promise<void>) =>
    inRollback(db, run);
  const load = (m: EntityManager, ...people: object[]) =>
    seedPeople(m, { people });
  const roles = (m: EntityManager) =>
    m.query<object[]>(
      `SELECT person_id AS person,entity_id AS entity,kind FROM person_roles ORDER BY 1,2,3`,
    );
  const linkedTo = async (m: EntityManager) =>
    (
      await m.query<{ entity_id: string | null }[]>(
        'SELECT entity_id FROM people ORDER BY id',
      )
    ).map((row) => row.entity_id);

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
        EntityRelationships1798711200000,
        EntityPeople1798711300000,
      ])
        await new migration().up(m.queryRunner);
      for (const [name, kind] of [
        ['acme', 'company'],
        ['beta', 'company'],
        ['solo', 'person'],
        ['solo-two', 'person'],
      ]) {
        await m.query('INSERT INTO entities(id,slug,kind) VALUES($1,$2,$3)', [
          `ent_${name}`,
          name,
          kind,
        ]);
        await m.query(
          'INSERT INTO entity_slugs(slug,entity_id) VALUES($1,$2)',
          [name, `ent_${name}`],
        );
        await m.query(
          `INSERT INTO entity_records(entity_id,change,author) VALUES($1,'Fixture','Public record')`,
          [`ent_${name}`],
        );
      }
    });
  }, 30_000);
  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('stores a person with several roles and links, adds no entity, and loading again changes nothing', () =>
    isolated(async (m) => {
      const entities = await m.query<object[]>(
        'SELECT * FROM entities ORDER BY id',
      );
      const ada = person(ADA, 'ada', {
        links: [{ url: 'https://ada.example.test', ...sourced }],
        roles: [
          role('acme', 'founder', {
            startedOn: '2024-01-01',
            endedOn: '2025-01-01',
          }),
          role('beta', 'board_member'),
        ],
      });
      const bo = person(BO, 'bo');
      expect(await load(m, ada, bo)).toEqual({
        created: 2,
        added: 0,
        skipped: 0,
      });
      expect(await load(m, ada, bo)).toEqual({
        created: 0,
        added: 0,
        skipped: 0,
      });
      expect(await roles(m)).toEqual([
        { person: ADA, entity: 'ent_acme', kind: 'founder' },
        { person: ADA, entity: 'ent_beta', kind: 'board_member' },
        { person: BO, entity: 'ent_acme', kind: 'founder' },
      ]);
      expect(await m.query('SELECT person_id,url FROM person_links')).toEqual([
        { person_id: ADA, url: 'https://ada.example.test' },
      ]);
      // The directory, the profiles and the search all read `entities`.
      expect(await m.query('SELECT * FROM entities ORDER BY id')).toEqual(
        entities,
      );
    }));

  it('gives a stored person what a later file adds, and refuses an id used for someone else', () =>
    isolated(async (m) => {
      await load(m, person(ADA, 'ada'));
      expect(
        await load(
          m,
          person(ADA, 'ada', {
            entityId: 'ent_solo',
            roles: [role('acme', 'founder'), role('beta', 'proposal_lead')],
          }),
        ),
      ).toEqual({ created: 0, added: 2, skipped: 0 });
      expect(await linkedTo(m)).toEqual(['ent_solo']);
      await expect(load(m, person(ADA, 'bo'))).rejects.toThrow(
        `${ADA} is already used for another person`,
      );
      await expect(load(m, person(BO, 'ada'))).rejects.toThrow(
        `${BO} has the address of ${ADA}`,
      );
    }));

  it.each([
    [{ entityId: 'ent_acme' }, /ent_acme is not a person/],
    [{ entityId: 'ent_nobody' }, /ent_nobody is not a person/],
    [{ roles: [role('nobody', 'founder')] }, /unknown entity ent_nobody/],
  ])('refuses a person with %j', (more, message) =>
    isolated((m) =>
      expect(load(m, person(ADA, 'ada', more))).rejects.toThrow(message),
    ),
  );

  it.each([' ', 'A talk'])(
    'the database refuses a role with the source "%s"',
    (evidence) =>
      isolated(async (m) => {
        await load(m, person(ADA, 'ada'));
        await expect(
          m.query(
            `INSERT INTO person_roles(person_id,entity_id,kind,basis,recorded_on,evidence)
          VALUES($1,'ent_beta','founder','public_record','2026-12-31',$2)`,
            [ADA, evidence],
          ),
        ).rejects.toThrow(/check constraint/);
      }),
  );

  it('removes a person with their roles and links, keeps the id and date only, and no import brings them back', () =>
    isolated(async (m) => {
      const file = [
        person(ADA, 'ada', {
          links: [{ url: 'https://ada.example.test', ...sourced }],
          roles: [role('acme', 'founder'), role('beta', 'board_member')],
        }),
        person(BO, 'bo'),
      ];
      await load(m, ...file);
      expect(await removePerson(m, ADA)).toBe('removed');
      expect(await removePerson(m, ADA)).toBe('already removed');
      await expect(removePerson(m, 'per_00000000000000ff')).rejects.toThrow(
        /No person/,
      );

      expect(await load(m, ...file)).toEqual({
        created: 0,
        added: 0,
        skipped: 1,
      });
      expect(await roles(m)).toEqual([
        { person: BO, entity: 'ent_acme', kind: 'founder' },
      ]);
      expect(await m.query('SELECT 1 FROM person_links')).toEqual([]);
      const [kept, ...more] = await m.query<object[]>(
        'SELECT * FROM removed_people',
      );
      expect(more).toEqual([]);
      expect(kept).toEqual({
        person_id: ADA,
        removed_on: expect.any(Date) as Date,
      });
      await expect(m.query('DELETE FROM removed_people')).rejects.toThrow(
        /append-only/,
      );
    }));

  it('a merge gives the roles to the entry that stays, each once', () =>
    isolated(async (m) => {
      await load(
        m,
        person(ADA, 'ada', {
          roles: [
            role('acme', 'founder'),
            role('acme', 'board_member'),
            role('beta', 'founder'),
          ],
        }),
      );
      await mergeNetwork(m, 'ent_acme', 'ent_beta');
      const after = [
        { person: ADA, entity: 'ent_beta', kind: 'board_member' },
        { person: ADA, entity: 'ent_beta', kind: 'founder' },
      ];
      expect(await roles(m)).toEqual(after);
      // A later file still names the entry that went.
      await load(m, person(ADA, 'ada', { roles: [role('acme', 'founder')] }));
      expect(await roles(m)).toEqual(after);
    }));

  it('a merge keeps the link between a person and an entity only while that entity is a person', () =>
    isolated(async (m) => {
      const ada = person(ADA, 'ada', { entityId: 'ent_solo' });
      await load(m, ada);
      await mergeNetwork(m, 'ent_solo', 'ent_solo-two');
      expect(await linkedTo(m)).toEqual(['ent_solo-two']);
      await mergeNetwork(m, 'ent_solo-two', 'ent_beta');
      expect(await linkedTo(m)).toEqual([null]);
      expect(await load(m, ada)).toEqual({ created: 0, added: 0, skipped: 0 });
      await expect(
        m.query(`UPDATE people SET entity_id='ent_solo' WHERE id=$1`, [ADA]),
      ).rejects.toThrow(/merged/);
    }));

  it('reverts and runs again, leaving the rest as it was', () =>
    isolated(async (m) => {
      const names = () =>
        m.query<{ name: string }[]>(
          `SELECT relname AS name FROM pg_class WHERE relnamespace=$1::regnamespace AND relkind='r' ORDER BY 1`,
          [schema],
        );
      const before = await names();
      const migration = new EntityPeople1798711300000();
      await migration.down(m.queryRunner);
      const own = ['people', 'person_links', 'person_roles', 'removed_people'];
      expect(await names()).toEqual(
        before.filter(({ name }) => !own.includes(name)),
      );
      await migration.up(m.queryRunner);
      expect(await names()).toEqual(before);
    }));
});
