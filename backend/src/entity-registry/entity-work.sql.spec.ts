import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MERGE_TIES_SQL } from '../entity-review/entity-merge.sql';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { EntityRegistry1796400000000 } from '../migrations/1796400000000-EntityRegistry';
import { EntityReviewAudit1796421000000 } from '../migrations/1796421000000-EntityReviewAudit';
import { EntityClaims1796422000000 } from '../migrations/1796422000000-EntityClaims';
import { EntityActionTies1796424700000 } from '../migrations/1796424700000-EntityActionTies';
import { EntityMerges1796425500000 } from '../migrations/1796425500000-EntityMerges';
import { EntityTieRoles1797001008000 } from '../migrations/1797001008000-EntityTieRoles';
import { EntityDRepLinks1798200838000 } from '../migrations/1798200838000-EntityDRepLinks';
import { EntityWorkRecords1798452000000 } from '../migrations/1798452000000-EntityWorkRecords';
import { GithubRepositories1798509600000 } from '../migrations/1798509600000-GithubRepositories';
import { EntityWorkNotFound1798583000000 } from '../migrations/1798583000000-EntityWorkNotFound';
import { GithubRepositoryWork1798848000000 } from '../migrations/1798848000000-GithubRepositoryWork';
import { catalystProposalIdsFor } from './catalyst-groups';
import entityWork from './data/entity-work-2026-12-30.json';
import type { EntityCatalogue, EntityWork } from './entity-registry.schema';
import {
  seedEntityCatalogue,
  seedEntityCatalogueWith,
} from './entity-registry.seed';
import { DROP_UNHELD_WORK_LINKS_SQL } from './entity-work.sql';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;

const sourced = {
  basis: 'public_record',
  recordedOn: '2026-12-29',
  evidence: 'https://example.test/about names it',
} as const;
type Kind = EntityWork['kind'];
const item = (kind: Kind, ref: string, more: object = {}) =>
  ({ kind, ref, ...sourced, ...more }) as EntityWork;
const award = (awardSource: string, awardId: string, more: object = {}) => ({
  network: 'mainnet',
  awardSource,
  awardId,
  status: 'suggested',
  ...sourced,
  ...more,
});
const confirmed = {
  status: 'confirmed',
  reviewer: 'Ada',
  reviewedOn: '2026-12-30',
};
const action = `${'a'.repeat(64)}#0`;
const administered = `${'b'.repeat(64)}#1`;

describe.skipIf(!url)('entity work records (PostgreSQL)', () => {
  const schema = `work_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource, db: DataSource;

  const entity = (name: string, work?: EntityWork[]) => ({
    id: `ent_${name}`,
    slug: name,
    kind: 'company',
    details: [
      {
        field: 'name',
        value: name,
        source: 'public_record',
        recordedOn: '2026-12-29',
        evidence: 'Own site',
      },
    ],
    actions: [
      { network: 'mainnet', actionRef: action, role: 'recipient', ...sourced },
      {
        network: 'mainnet',
        actionRef: administered,
        role: 'administrator',
        ...sourced,
      },
    ],
    proposals: [
      {
        network: 'mainnet',
        proposalSource: 'amaru',
        proposalId: `${name}-1`,
        ...sourced,
      },
      // As a reviewer writes a tie, naming the cycle too.
      {
        network: 'mainnet',
        proposalSource: 'group/intersect/cycle/2026',
        proposalId: `${name}-2`,
        ...sourced,
      },
    ],
    groups: [],
    dreps: [],
    ...(work ? { work } : {}),
  });
  const nothing = (
    type: 'code' | 'leaderboard_app',
    recordedOn = '2026-12-30',
    lookedIn = 'https://example.test',
  ) => ({ type, recordedOn, lookedIn });
  const without = (
    name: string,
    nothingFound: ReturnType<typeof nothing>[],
    work?: EntityWork[],
  ) => ({ ...entity(name, work), nothingFound });
  const notFound = () =>
    db.query<unknown[]>(
      'SELECT entity_id,work_type,recorded_on::text,looked_in FROM entity_work_not_found ORDER BY 1,2',
    );
  const load = (...entities: ReturnType<typeof entity>[]) =>
    seedEntityCatalogue(db, {
      version: randomUUID(),
      entities,
    });
  const items = () =>
    db.query<unknown[]>(
      'SELECT entity_id,kind,ref,shared FROM entity_work_items ORDER BY 1,2,3',
    );
  const links = () =>
    db.query<Record<string, unknown>[]>(
      `SELECT ref,award_source,award_id,status,reviewer,reviewed_on::text FROM entity_work_links ORDER BY 1,2,3`,
    );

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    await db.transaction(async ({ queryRunner: r }) => {
      for (const migration of [
        FundingGroups1796175000000,
        EntityRegistry1796400000000,
        EntityReviewAudit1796421000000,
        EntityClaims1796422000000,
        EntityActionTies1796424700000,
        EntityMerges1796425500000,
        EntityTieRoles1797001008000,
        EntityDRepLinks1798200838000,
        EntityWorkRecords1798452000000,
        GithubRepositories1798509600000,
        EntityWorkNotFound1798583000000,
        GithubRepositoryWork1798848000000,
      ])
        await new migration().up(r);
    });
    await load(entity('zkfold'), entity('beta'), entity('gamma'));
  }, 30_000);
  beforeEach(() =>
    db.query('TRUNCATE entity_work_items,entity_work_not_found CASCADE'),
  );
  afterAll(async () => {
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  it('holds two organisations, a repository and two apps, and loading them again changes nothing', async () => {
    const [catalyst] = catalystProposalIdsFor('zkfold');
    const work = [
      item('github_organisation', 'zkfold', {
        leftOut: [
          { repository: 'a-fork', reason: 'Fork', recordedOn: '2026-12-29' },
        ],
      }),
      item('github_organisation', 'zkfold-labs'),
      item('github_repository', 'other-org/tool.js', {
        awards: [
          award('cardano_treasury', action, confirmed),
          award('amaru', 'zkfold-1'),
          award('intersect', 'zkfold-2'),
          award('project_catalyst', catalyst),
        ],
      }),
      item('leaderboard_app', "project-newm's-marketplace"),
      item('leaderboard_app', '5am.earth'),
    ];
    expect(await load(entity('zkfold', work))).toEqual({
      created: 0,
      tiesAdded: 10,
    });
    expect(await items()).toHaveLength(5);
    expect(await links()).toEqual([
      expect.objectContaining({
        award_source: 'amaru',
        status: 'suggested',
        reviewer: null,
      }),
      expect.objectContaining({
        award_source: 'cardano_treasury',
        status: 'confirmed',
        reviewer: 'Ada',
        reviewed_on: '2026-12-30',
      }),
      expect.objectContaining({ award_source: 'intersect' }),
      expect.objectContaining({
        award_source: 'project_catalyst',
        award_id: catalyst,
      }),
    ]);
    expect(
      await db.query(
        'SELECT entity_id,ref,repository,reason FROM entity_work_left_out',
      ),
    ).toEqual([
      {
        entity_id: 'ent_zkfold',
        ref: 'zkfold',
        repository: 'a-fork',
        reason: 'Fork',
      },
    ]);
    const before = [await items(), await links()];
    expect(await load(entity('zkfold', work))).toEqual({
      created: 0,
      tiesAdded: 0,
    });
    expect([await items(), await links()]).toEqual(before);
  });

  it('accepts one repository on two entities only when both mark it shared', async () => {
    const repo = (shared: boolean) => [
      item('github_repository', 'pragma-org/amaru', shared ? { shared } : {}),
    ];
    for (const [a, b] of [
      [false, false],
      [true, false],
      [false, true],
    ])
      await expect(
        load(entity('zkfold', repo(a)), entity('beta', repo(b))),
      ).rejects.toThrow('must be marked shared: pragma-org/amaru');
    expect(await items()).toEqual([]);

    // A later file adds the second entity, and marks the first one's record too.
    await load(entity('zkfold', repo(false)));
    await expect(load(entity('beta', repo(true)))).rejects.toThrow(
      'of ent_zkfold',
    );
    await load(entity('beta', repo(true)), entity('zkfold', repo(true)));
    expect(await items()).toMatchObject([{ shared: true }, { shared: true }]);
    await load(entity('zkfold', repo(false)));
    expect(await items()).toMatchObject([{ shared: true }, { shared: true }]);
  });

  it('counts a repository as held by the entity that holds its organisation, unless it is left out', async () => {
    const org = (more = {}) =>
      entity('zkfold', [item('github_organisation', 'pragma-org', more)]);
    const repo = (more = {}) =>
      entity('beta', [item('github_repository', 'pragma-org/amaru', more)]);
    await expect(load(org(), repo())).rejects.toThrow(
      'also held by ent_zkfold',
    );
    await load(org(), repo({ shared: true }));
    await db.query('TRUNCATE entity_work_items CASCADE');
    await load(
      org({
        leftOut: [
          {
            repository: 'amaru',
            reason: 'Work of beta',
            recordedOn: '2026-12-29',
          },
        ],
      }),
      repo(),
    );
    expect(await items()).toHaveLength(2);
  });

  it.each([
    ['a treasury withdrawal', 'cardano_treasury', `${'c'.repeat(64)}#0`],
    ['a withdrawal it only administers', 'cardano_treasury', administered],
    ["another entity's grant", 'amaru', 'beta-1'],
    [
      'a Catalyst proposal',
      'project_catalyst',
      '00000000-0000-4000-8000-000000000000',
    ],
  ])(
    'refuses a link to %s that the entity does not hold',
    async (_, source, id) => {
      await expect(
        load(
          entity('zkfold', [
            item('leaderboard_app', 'app', { awards: [award(source, id)] }),
          ]),
        ),
      ).rejects.toThrow(
        `zkfold does not hold the award of app: ${source} ${id}`,
      );
      expect(await items()).toEqual([]);
    },
  );

  it('confirms a suggested link from a later file and never takes a confirmation back', async () => {
    const linked = (more = {}) =>
      load(
        entity('zkfold', [
          item('leaderboard_app', 'app', {
            awards: [award('amaru', 'zkfold-1', more)],
          }),
        ]),
      );
    await linked();
    expect(await linked(confirmed)).toEqual({ created: 0, tiesAdded: 1 });
    expect(await linked()).toEqual({ created: 0, tiesAdded: 0 });
    expect(await linked({ ...confirmed, reviewer: 'Grace' })).toEqual({
      created: 0,
      tiesAdded: 0,
    });
    expect(await links()).toMatchObject([
      { status: 'confirmed', reviewer: 'Ada' },
    ]);
    for (const reviewed of [
      'reviewer=NULL',
      'reviewed_on=NULL',
      "status='suggested'",
    ])
      await expect(
        db.query(`UPDATE entity_work_links SET ${reviewed}`),
      ).rejects.toThrow('entity_work_link_reviewed');
  });

  it('leaves out a link to an award that a reviewer removed, and keeps the work', async () => {
    const r = db.createQueryRunner();
    await r.connect();
    await r.query(`DELETE FROM entity_proposals WHERE entity_id='ent_gamma';
      DELETE FROM entity_governance_actions WHERE entity_id='ent_gamma';
      INSERT INTO entity_untied_actions(entity_id,network,action_ref,reason) VALUES('ent_gamma','mainnet','${action}','Not theirs');
      WITH record AS (INSERT INTO entity_records(entity_id,change,author)
        VALUES('ent_gamma','Proposal tie removed','Lido Nation') RETURNING id)
      INSERT INTO entity_review_audit(entity_id,network,reviewer_stake_address,decision,reason,details,record_id)
      SELECT 'ent_gamma','mainnet','stake1','proposal_untied','Not theirs',
        '{"proposalSource":"group/intersect/cycle/2026","proposalId":"gamma-2"}',id FROM record`);
    await r.release();
    const gamma = entity('gamma', [
      item('leaderboard_app', 'app', {
        awards: [
          award('cardano_treasury', action),
          award('intersect', 'gamma-2'),
          award('amaru', 'gamma-1'),
        ],
      }),
    ]);
    await load(gamma);
    expect(await items()).toHaveLength(1);
    expect(await links()).toMatchObject([{ award_id: 'gamma-1' }]);
  });

  it('leaves out a link to an award that a reviewer removed before a merge', async () => {
    const r = db.createQueryRunner();
    await r.connect();
    await r.startTransaction();
    try {
      await r.query(
        `WITH record AS (INSERT INTO entity_records(entity_id,change,author)
          VALUES('ent_gamma','Proposal tie removed','Lido Nation') RETURNING id)
        INSERT INTO entity_review_audit(entity_id,network,reviewer_stake_address,decision,reason,details,record_id)
        SELECT 'ent_gamma','mainnet','stake1','proposal_untied','Not theirs',
          '{"proposalSource":"amaru","proposalId":"removed-1"}',id FROM record`,
      );
      await r.query(`WITH record AS (INSERT INTO entity_records(entity_id,change,author)
          VALUES('ent_beta','Merged','Lido Nation') RETURNING id)
        INSERT INTO entity_merges(entity_id,into_entity_id,record_id)
        SELECT 'ent_gamma','ent_beta',id FROM record`);
      await seedEntityCatalogueWith(r.manager, {
        version: randomUUID(),
        entities: [
          entity('beta', [
            item('leaderboard_app', 'app', {
              awards: [award('amaru', 'removed-1'), award('amaru', 'beta-1')],
            }),
          ]),
        ],
      });
      expect(
        await r.query('SELECT entity_id,award_id FROM entity_work_links'),
      ).toEqual([{ entity_id: 'ent_beta', award_id: 'beta-1' }]);
    } finally {
      await r.rollbackTransaction();
      await r.release();
    }
  });

  it('keeps the recipient tie, and the link it holds, when the entry that stays only administers the action', async () => {
    await load(
      entity('zkfold', [
        item('leaderboard_app', 'app', {
          awards: [award('cardano_treasury', action, confirmed)],
        }),
      ]),
    );
    const r = db.createQueryRunner();
    await r.connect();
    await r.startTransaction();
    try {
      await r.query(
        `UPDATE entity_governance_actions SET role='administrator',evidence='Administers it' WHERE entity_id='ent_beta'`,
      );
      for (const sql of MERGE_TIES_SQL)
        await r.query(sql, ['ent_zkfold', 'ent_beta']);
      expect(
        await r.query(
          `SELECT action_ref,role,evidence FROM entity_governance_actions WHERE entity_id='ent_beta' ORDER BY 1`,
        ),
      ).toEqual([
        { action_ref: action, role: 'recipient', evidence: sourced.evidence },
        {
          action_ref: administered,
          role: 'administrator',
          evidence: 'Administers it',
        },
      ]);
      await r.query(DROP_UNHELD_WORK_LINKS_SQL, ['ent_beta']);
      expect(
        await r.query('SELECT entity_id,status FROM entity_work_links'),
      ).toEqual([{ entity_id: 'ent_beta', status: 'confirmed' }]);
    } finally {
      await r.rollbackTransaction();
      await r.release();
    }
  });

  it.each(['.', '..'])(
    'refuses %s as a repository name in the database',
    async (name) => {
      await expect(
        db.query(
          `INSERT INTO entity_work_items(entity_id,kind,ref,basis,recorded_on,evidence)
          VALUES('ent_zkfold','github_repository',$1,'public_record','2026-12-29','Own site')`,
          [`zkfold/${name}`],
        ),
      ).rejects.toThrow('check constraint');
      await load(entity('zkfold', [item('github_organisation', 'zkfold')]));
      await expect(
        db.query(
          `INSERT INTO entity_work_left_out(entity_id,ref,repository,reason,recorded_on)
          VALUES('ent_zkfold','zkfold',$1,'Fork','2026-12-29')`,
          [name],
        ),
      ).rejects.toThrow('check constraint');
    },
  );

  it('moves work to the entry that stays in a merge, and keeps a confirmed link over a suggested one', async () => {
    const both = (name: string, more: object, own: string) =>
      entity(name, [
        item('github_repository', 'both/repo', {
          shared: true,
          awards: [award('cardano_treasury', action, more)],
        }),
        item('github_organisation', own, {
          leftOut: [
            { repository: 'fork', reason: 'Fork', recordedOn: '2026-12-29' },
          ],
          awards: [award('amaru', `${name}-1`)],
        }),
      ]);
    await load(
      both('zkfold', confirmed, 'zkfold'),
      both('beta', {}, 'beta-org'),
    );
    await db.query(
      `UPDATE entity_work_links SET progress_name='Tracker',progress_url='https://zkfold.test/progress'
       WHERE entity_id='ent_zkfold' AND ref='both/repo'`,
    );
    const r = db.createQueryRunner();
    await r.connect();
    await r.startTransaction();
    try {
      for (const sql of MERGE_TIES_SQL)
        await r.query(sql, ['ent_zkfold', 'ent_beta']);
      expect(
        await r.query(
          'SELECT entity_id,ref FROM entity_work_items ORDER BY ref',
        ),
      ).toEqual(
        ['beta-org', 'both/repo', 'zkfold'].map((ref) => ({
          entity_id: 'ent_beta',
          ref,
        })),
      );
      expect(
        await r.query(
          'SELECT entity_id,ref,status,progress_name FROM entity_work_links ORDER BY ref',
        ),
      ).toEqual(
        [
          { ref: 'beta-org', status: 'suggested', progress_name: null },
          { ref: 'both/repo', status: 'confirmed', progress_name: 'Tracker' },
          { ref: 'zkfold', status: 'suggested', progress_name: null },
        ].map((link) => ({ entity_id: 'ent_beta', ...link })),
      );
      expect(
        await r.query(
          'SELECT entity_id,ref FROM entity_work_left_out ORDER BY ref',
        ),
      ).toHaveLength(2);
    } finally {
      await r.rollbackTransaction();
      await r.release();
    }
  });

  it('records that nothing was found, and loading it again changes nothing', async () => {
    const searched = without('beta', [
      nothing('code'),
      nothing('leaderboard_app'),
    ]);
    expect(await load(searched)).toEqual({ created: 0, tiesAdded: 2 });
    const before = await notFound();
    expect(before).toEqual([
      {
        entity_id: 'ent_beta',
        work_type: 'code',
        recorded_on: '2026-12-30',
        looked_in: 'https://example.test',
      },
      {
        entity_id: 'ent_beta',
        work_type: 'leaderboard_app',
        recorded_on: '2026-12-30',
        looked_in: 'https://example.test',
      },
    ]);
    expect(await load(searched)).toEqual({ created: 0, tiesAdded: 0 });
    expect(await notFound()).toEqual(before);
  });

  it('takes the date of a later search, never of an earlier one', async () => {
    await load(without('beta', [nothing('code', '2026-12-30')]));
    await load(without('beta', [nothing('code', '2027-06-01', 'New site')]));
    await load(without('beta', [nothing('code', '2027-01-01', 'Old site')]));
    expect(await notFound()).toEqual([
      expect.objectContaining({
        recorded_on: '2027-06-01',
        looked_in: 'New site',
      }),
    ]);
  });

  it('replaces "nothing found" with work of the same type only, and keeps the work after that', async () => {
    const both = [nothing('code'), nothing('leaderboard_app')];
    await load(without('beta', both), without('gamma', both));
    await load(
      entity('beta', [item('github_repository', 'beta/node')]),
      entity('gamma', [item('leaderboard_app', 'gamma')]),
    );
    const left = [
      expect.objectContaining({
        entity_id: 'ent_beta',
        work_type: 'leaderboard_app',
      }),
      expect.objectContaining({ entity_id: 'ent_gamma', work_type: 'code' }),
    ];
    expect(await notFound()).toEqual(left);
    await load(without('beta', [nothing('code', '2027-06-01')]));
    expect(await notFound()).toEqual(left);
    expect(await items()).toHaveLength(2);
  });

  it('keeps "nothing found" in a merge only when neither entry has work of that type', async () => {
    await load(
      without(
        'zkfold',
        [nothing('leaderboard_app', '2027-02-01', 'Later')],
        [item('github_organisation', 'zkfold')],
      ),
      without('beta', [nothing('code'), nothing('leaderboard_app')]),
    );
    const r = db.createQueryRunner();
    await r.connect();
    await r.startTransaction();
    try {
      const merge = async (goes: string, stays: string) => {
        await r.query('SAVEPOINT merge');
        for (const sql of MERGE_TIES_SQL) await r.query(sql, [goes, stays]);
        const rows = (await r.query(
          'SELECT entity_id,work_type,looked_in FROM entity_work_not_found ORDER BY 1,2',
        )) as unknown[];
        await r.query('ROLLBACK TO SAVEPOINT merge');
        return rows;
      };
      for (const [goes, stays] of [
        ['ent_zkfold', 'ent_beta'],
        ['ent_beta', 'ent_zkfold'],
      ])
        expect(await merge(goes, stays)).toEqual([
          {
            entity_id: stays,
            work_type: 'leaderboard_app',
            looked_in: 'Later',
          },
        ]);
      // Nobody looked for the work of the entry that stays: what is known of the other is kept.
      await r.query(
        `DELETE FROM entity_work_not_found WHERE entity_id='ent_zkfold'`,
      );
      await r.query('DELETE FROM entity_work_items');
      expect(await merge('ent_beta', 'ent_zkfold')).toEqual([
        expect.objectContaining({ entity_id: 'ent_zkfold', work_type: 'code' }),
        expect.objectContaining({
          entity_id: 'ent_zkfold',
          work_type: 'leaderboard_app',
        }),
      ]);
    } finally {
      await r.rollbackTransaction();
      await r.release();
    }
  });

  it('loads the work catalogue, where two entities share work only when both say so, and again without change', async () => {
    const r = db.createQueryRunner();
    await r.connect();
    await r.startTransaction();
    try {
      // The other tests hold work for an entry with this name.
      const catalogue = {
        ...entityWork,
        entities: entityWork.entities.filter(({ slug }) => slug !== 'zkfold'),
      };
      await seedEntityCatalogueWith(r.manager, catalogue);
      const counts = async () =>
        (await r.query(`SELECT (SELECT count(*)::int FROM entity_work_items) AS items,
          (SELECT count(*)::int FROM entity_work_left_out) AS "leftOut",
          (SELECT count(*)::int FROM entity_work_not_found) AS "notFound"`)) as unknown[];
      const all = catalogue.entities as EntityCatalogue['entities'];
      const expected = [
        {
          items: all.flatMap((e) => e.work ?? []).length,
          leftOut: all.flatMap((e) =>
            (e.work ?? []).flatMap((w) =>
              w.kind === 'github_organisation' ? (w.leftOut ?? []) : [],
            ),
          ).length,
          notFound: all.flatMap((e) => e.nothingFound ?? []).length,
        },
      ];
      expect(await counts()).toEqual(expected);
      expect(
        await seedEntityCatalogueWith(r.manager, {
          ...catalogue,
          version: randomUUID(),
        }),
      ).toEqual({ created: 0, tiesAdded: 0 });
      expect(await counts()).toEqual(expected);
    } finally {
      await r.rollbackTransaction();
      await r.release();
    }
  }, 30_000);

  it('gives the work of an entry that was merged to the entry that stays', async () => {
    const r = db.createQueryRunner();
    await r.connect();
    await r.startTransaction();
    try {
      for (const sql of MERGE_TIES_SQL)
        await r.query(sql, ['ent_zkfold', 'ent_beta']);
      await r.query(
        `INSERT INTO entity_merges(entity_id,into_entity_id,record_id)
        SELECT 'ent_zkfold','ent_beta',max(id) FROM entity_records WHERE entity_id='ent_beta'`,
      );
      const bare = { actions: [], proposals: [] };
      await seedEntityCatalogueWith(r.manager, {
        version: randomUUID(),
        entities: [
          {
            ...entity('zkfold', [item('github_organisation', 'zkfold')]),
            ...bare,
          },
          { ...without('beta', [nothing('code')]), ...bare },
        ],
      });
      expect(
        await r.query('SELECT entity_id,ref FROM entity_work_items'),
      ).toEqual([{ entity_id: 'ent_beta', ref: 'zkfold' }]);
      expect(await r.query('SELECT 1 FROM entity_work_not_found')).toEqual([]);
    } finally {
      await r.rollbackTransaction();
      await r.release();
    }
  });

  it('reverts only its own tables', async () => {
    const tables = () =>
      db.query<{ tablename: string }[]>(
        `SELECT tablename FROM pg_tables WHERE schemaname=$1 ORDER BY 1`,
        [schema],
      );
    const before = await tables();
    const migration = new EntityWorkRecords1798452000000();
    const notFound = new EntityWorkNotFound1798583000000();
    const repositories = new GithubRepositories1798509600000();
    const work = new GithubRepositoryWork1798848000000();
    const r = db.createQueryRunner();
    await r.connect();
    try {
      await work.down(r);
      await repositories.down(r);
      await notFound.down(r);
      await migration.down(r);
      expect(await tables()).toEqual(
        before.filter(
          ({ tablename }) => !/^(entity_work|github)/.test(tablename),
        ),
      );
      await migration.up(r);
      await notFound.up(r);
      await repositories.up(r);
      await work.up(r);
    } finally {
      await r.release();
    }
    expect(await tables()).toEqual(before);
  });
});
