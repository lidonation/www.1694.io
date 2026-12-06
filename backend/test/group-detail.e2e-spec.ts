import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { FundingGroups1796175000000 } from '../src/migrations/1796175000000-FundingGroups';
import { FundingDirectoryIdentity1796389800000 } from '../src/migrations/1796389800000-FundingDirectoryIdentity';
import { EntityRegistry1796400000000 } from '../src/migrations/1796400000000-EntityRegistry';
import { GroupDetailService } from '../src/funding-groups/group-detail.service';
import { GroupDetailController } from '../src/funding-groups/group-detail.controller';
import type { GroupDetail } from '../src/funding-groups/group-detail.contract';
import catalogue from '../src/funding-groups/data/catalogue-v2.json';
import lists from '../src/funding-groups/data/proposal-lists-2026-11-19.json';

const url = process.env.FUNDING_TEST_DATABASE_URL;
describe.skipIf(!url)('group detail HTTP and PostgreSQL #527', () => {
  let db: DataSource, admin: DataSource, app: INestApplication;
  const schema = `detail_${randomUUID().replaceAll('-', '')}`;
  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await new FundingGroups1796175000000().up(runner);
      await new FundingDirectoryIdentity1796389800000().up(runner);
      await new EntityRegistry1796400000000().up(runner);
      await runner.commitTransaction();
    } catch (e) {
      await runner.rollbackTransaction();
      throw e;
    } finally {
      await runner.release();
    }
    const module = await Test.createTestingModule({
      controllers: [GroupDetailController],
      providers: [
        GroupDetailService,
        { provide: getDataSourceToken(), useValue: db },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.destroy();
    }
  });
  async function get(slug: string, query = '') {
    const response = await request(app.getHttpServer() as Server)
      .get(`/funding-groups/${slug}${query}`)
      .expect(200);
    expect(response.headers['set-cookie']).toBeUndefined();
    const parsed = JSON.parse(response.text) as GroupDetail;
    expect(response.headers['cache-control']).toBe(
      parsed.process.status === 'read-failed' ||
        parsed.ownWork.status === 'read-failed'
        ? 'no-store'
        : 'public, max-age=60',
    );
    return parsed;
  }
  it('serves the five identities without leaking linked group records, figures or mandate', async () => {
    for (const slug of [
      'intersect',
      'amaru',
      'pragma',
      'cardano-builder-dao',
      'alphagrowth',
    ]) {
      const body = await get(slug);
      expect(body.identity.slug).toBe(slug);
      expect(body.identity.identitySource.readAt).toMatch(
        /^\d{4}-\d{2}-\d{2}$/,
      );
      expect(body.provenance.sources.length).toBeGreaterThan(0);
      expect(body).not.toHaveProperty('figures');
      expect(body).not.toHaveProperty('mandate');
      if (body.process.status === 'published') {
        expect(body.process.cycles.map((c) => c.slug)).toEqual([
          'cardano-budget-2026',
          '2025-cardano-budget',
        ]);
        expect(body.process.selectedCycle).toBe('cardano-budget-2026');
        expect(body.process.cycles[1]).toMatchObject({
          startDate: '2025-04-01',
          endDate: '2025-05-05',
        });
        expect(body.process.budgetRecords).toBe(
          '/cardano-governance-proposals?group=intersect&cycle=cardano-budget-2026',
        );
        expect(body.process.participation).toEqual({
          label: 'Take part at Intersect',
          url: 'https://hydra-voting.intersectmbo.org/',
        });
        expect(body.process.cycles[1]).toMatchObject({
          stale: false,
          pollThreshold: { percent: 50, comparison: 'gt' },
        });
      } else if (slug === 'pragma') {
        expect(body.process.status).toBe('no-process');
        for (const key of [
          'cycles',
          'figures',
          'mandate',
          'budgetRecords',
          'participation',
        ])
          expect(body.process).not.toHaveProperty(key);
      } else {
        expect(body.process).toMatchObject({
          status: 'dates-unconfirmed',
          cycles: [],
          selectedCycle: null,
          budgetRecords: `/cardano-governance-proposals?group=${slug}`,
          participation:
            slug === 'cardano-builder-dao'
              ? {
                  label: 'Member portal on Clarity',
                  url: 'https://www.clarity.vote/organizations/cardano/CBDAORound2',
                }
              : null,
        });
      }
    }
    const amaru = await get('amaru');
    expect(amaru.relationships[0]).toMatchObject({
      type: 'project-of',
      groupSlug: 'pragma',
      source: { readAt: amaru.relationships[0].source.readAt },
    });
    expect(amaru.fundingRoles.recipient.status).toBe('unresolved');
    expect(amaru.ownWork.status).toBe('no-verified-records');
    expect(amaru.ownWork.coverage).toContain('incomplete');
  });
  it('corrects bad cycles only within the requested group; missing slugs are 404', async () => {
    const corrected = await get('intersect', '?cycle=absent');
    expect(corrected.correction).toEqual({
      corrected: true,
      requestedCycle: 'absent',
      cycle: 'cardano-budget-2026',
    });
    const historical = await get('intersect', '?cycle=2025-cardano-budget');
    expect(historical.correction.corrected).toBe(false);
    expect(historical.process).toMatchObject({
      selectedCycle: '2025-cardano-budget',
    });
    for (const slug of ['amaru', 'pragma']) {
      expect(
        (await get(slug, '?cycle=cardano-budget-2026')).correction,
      ).toEqual({
        corrected: true,
        requestedCycle: 'cardano-budget-2026',
        cycle: null,
      });
    }
    await request(app.getHttpServer() as Server)
      .get('/funding-groups/not-real')
      .expect(404);
  });
  it('uses the curated entity pairing without duplicating biography; standalone includes official host', async () => {
    const body = await get('amaru');
    expect(body.identity).toMatchObject({
      variant: 'entity-linked',
      entity: {
        id: 'ent_amaru',
        slug: 'amaru',
        href: '/cardano-treasury-funded-entities/amaru',
      },
    });
    for (const key of ['logo', 'description', 'officialSite'])
      expect(body.identity).not.toHaveProperty(key);
    await db.query(`DELETE FROM entity_groups WHERE group_slug='amaru'`);
    try {
      const standalone = (await get('amaru')).identity;
      expect(standalone).toMatchObject({
        variant: 'standalone',
      });
      if (standalone.variant === 'standalone') {
        expect(standalone.officialSite.host).toBe(
          new URL(standalone.officialSite.url).host,
        );
        expect(standalone.description.length).toBeGreaterThan(0);
      }
    } finally {
      await db.query(`INSERT INTO entity_groups VALUES('ent_amaru','amaru')`);
    }
  });
  it('does not guess between multiple curated entity pairings', async () => {
    await db.query(`INSERT INTO entity_groups VALUES('ent_intersect','amaru')`);
    try {
      await request(app.getHttpServer() as Server)
        .get('/funding-groups/amaru')
        .expect(503);
    } finally {
      await db.query(
        `DELETE FROM entity_groups WHERE entity_id='ent_intersect' AND group_slug='amaru'`,
      );
    }
  });
  it('returns a canonical own-work award once even when received and administered across two cycles', async () => {
    const source = {
      url: 'https://example.org/award',
      readAt: '2026-11-19',
      note: 'Test-only recipient evidence',
    };
    const known = (id: string) => ({ status: 'known', id, source });
    const row = {
      ...lists[0].proposalList.rows[0],
      id: 'test-canonical-award',
      attribution: {
        origin: known('treasury'),
        approvalProcess: known('intersect'),
        administrator: known('intersect'),
        recipient: known('intersect'),
      },
    };
    const payload = { ...lists[0].proposalList, rows: [row] };
    await db.query(
      `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList}',$1::jsonb) WHERE group_slug='intersect'`,
      [JSON.stringify(payload)],
    );
    try {
      const body = await get('intersect');
      expect(body.ownWork.status).toBe('records');
      expect(body.ownWork.records).toHaveLength(1);
      expect(body.ownWork.records[0]).toMatchObject({
        id: row.id,
        attribution: row.attribution,
      });
      expect(body.ownWork.records[0].evidence).toContainEqual({
        url: source.url,
        readAt: source.readAt,
      });
      expect(body.ownWork.records[0].recordHref).toBe(
        `/cardano-governance-proposals/${row.id}`,
      );
      expect((await get('amaru')).ownWork.records).toEqual([]);
      row.attribution.recipient = known('ent_amaru');
      await db.query(
        `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList}',$1::jsonb) WHERE group_slug='intersect'`,
        [JSON.stringify(payload)],
      );
      expect((await get('intersect')).ownWork.records).toEqual([]);
      expect((await get('amaru')).ownWork.records).toHaveLength(1);
    } finally {
      await db.query(
        `UPDATE funding_cycles SET record=record-'proposalList' WHERE group_slug='intersect'`,
      );
    }
  });

  it('does not publish an invalid date provenance and uses only defaults with records', async () => {
    await db.query(
      `UPDATE funding_cycles SET record=jsonb_set(record,'{evidence}','[]'::jsonb) WHERE group_slug='intersect' AND slug='cardano-budget-2026'`,
    );
    try {
      const body = await get('intersect', '?cycle=cardano-budget-2026');
      expect(body.process).toMatchObject({
        selectedCycle: '2025-cardano-budget',
        defaultCycle: '2025-cardano-budget',
      });
      expect(body.correction.corrected).toBe(true);
    } finally {
      await db.query(
        `UPDATE funding_cycles SET record=jsonb_set(record,'{evidence}',$1::jsonb) WHERE group_slug='intersect' AND slug='cardano-budget-2026'`,
        [JSON.stringify(catalogue.cycles[1].evidence)],
      );
    }
    await db.query(`ALTER TABLE funding_cycle_actions RENAME TO saved_actions`);
    await db.query(
      `CREATE TABLE funding_cycle_actions (LIKE saved_actions INCLUDING ALL)`,
    );
    try {
      expect((await get('intersect', '?cycle=absent')).process).toMatchObject({
        status: 'dates-unconfirmed',
        defaultCycle: null,
        selectedCycle: null,
        budgetRecords: '/cardano-governance-proposals?group=intersect',
      });
      await db.query(
        `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList}',$1::jsonb) WHERE group_slug='intersect' AND slug='cardano-budget-2026'`,
        [JSON.stringify(lists[0].proposalList)],
      );
      expect((await get('intersect')).process).toMatchObject({
        status: 'published',
        defaultCycle: 'cardano-budget-2026',
      });
    } finally {
      await db.query(
        `UPDATE funding_cycles SET record=record-'proposalList' WHERE group_slug='intersect'`,
      );
      await db.query(
        'DROP TABLE funding_cycle_actions; ALTER TABLE saved_actions RENAME TO funding_cycle_actions',
      );
    }
  });
  it('uses the typed SQL dates, not record-level copies, and never leaks process sources across groups', async () => {
    await db.query(
      `UPDATE funding_cycles SET record=record || '{"startDate":"2099-01-01","groupSlug":"amaru"}'::jsonb WHERE group_slug='intersect'`,
    );
    try {
      const body = await get('intersect');
      expect(body.process.status).toBe('published');
      if ('cycles' in body.process)
        expect(body.process.cycles[1].startDate).toBe('2025-04-01');
      expect((await get('amaru')).process).toMatchObject({ cycles: [] });
    } finally {
      await db.query(
        `UPDATE funding_cycles SET record=record-'startDate'-'groupSlug' WHERE group_slug='intersect'`,
      );
    }
  });
  it('keeps a valid process when own-work history fails and accepts structured cycle input only as a correction', async () => {
    await db.query(
      `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList}','{"rows":null}'::jsonb) WHERE group_slug='intersect'`,
    );
    try {
      const body = await get('intersect', '?cycle=one&cycle=two');
      expect(body.process.status).toBe('published');
      expect(body.ownWork).toMatchObject({
        status: 'read-failed',
        records: [],
        retryable: true,
      });
      expect(body.correction).toEqual({
        corrected: true,
        requestedCycle: null,
        cycle: 'cardano-budget-2026',
      });
    } finally {
      await db.query(
        `UPDATE funding_cycles SET record=record-'proposalList' WHERE group_slug='intersect'`,
      );
    }
  });
  it('keeps identity when cycle reads fail and never reports dates-unconfirmed for a read failure', async () => {
    await db.query(
      'ALTER TABLE funding_cycle_actions RENAME TO hidden_actions',
    );
    try {
      const body = await get('intersect');
      expect(body.identity.slug).toBe('intersect');
      expect(body.process).toMatchObject({
        status: 'read-failed',
        retryable: true,
      });
      expect(body.process).not.toHaveProperty('cycles');
    } finally {
      await db.query(
        'ALTER TABLE hidden_actions RENAME TO funding_cycle_actions',
      );
    }
  });
});
