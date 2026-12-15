import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { GovtoolSurveysController } from './govtool-surveys.controller';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BudgetPollRegistry1796166000000 } from '../migrations/1796166000000-BudgetPollRegistry';
import { GovtoolSurveyProvider } from './govtool-survey-provider';

const url = process.env.BUDGET_TEST_DATABASE_URL;
describe.skipIf(!url)('GovTool survey provider against PostgreSQL', () => {
  const schema = `govtool_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource;
  let db: DataSource;
  let provider: GovtoolSurveyProvider;
  let app: INestApplication;

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA ${schema}`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const runner = db.createQueryRunner();
    try {
      await new BudgetPollRegistry1796166000000().up(runner);
    } finally {
      await runner.release();
    }
    await db.query('CREATE TABLE funding_cycles(record jsonb)');
    await db.query('INSERT INTO funding_cycles VALUES ($1)', [
      {
        proposalList: {
          rows: [
            {
              id: 'canonical#1',
              title: 'Bridge 100%',
              poll: { proposalId: '10' },
            },
            { id: '11', title: 'Closed bridge' },
            { id: '14', title: 'Bridge 1000', detail: { legacyIds: ['12'] } },
          ],
        },
      },
    ]);
    // A freshly created fixture has no row statistics yet. Without them the
    // lateral JSON expansion overestimates this one row and triggers LLVM JIT.
    await db.query('ANALYZE funding_cycles');
    await db.query(`INSERT INTO budget_poll_registry VALUES
      ('10','9','r1',true,true), ('11','10','r1',false,true),
      ('12','11','r1',false,true), ('13','12','r1',true,false),
      ('14','13','r1',true,true)`);
    await db.query("INSERT INTO budget_poll_registry_intent VALUES ('14')");
    await db.query(`INSERT INTO budget_poll_registry_response VALUES
      ('9','1','private-drep-key',true), ('9','2','another-key',false),
      ('10','3','third-key',true)`);
    provider = new GovtoolSurveyProvider(db);
    const module = await Test.createTestingModule({
      controllers: [GovtoolSurveysController],
      providers: [{ provide: GovtoolSurveyProvider, useValue: provider }],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    if (db?.isInitialized) await db.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.destroy();
    }
  });

  it('lists known open and closed polls, including one with no answers', async () => {
    const { data } = await provider.list({ order: 'closing' });
    expect(
      data.map(({ proposalId, status, responses }) => [
        proposalId,
        status,
        responses,
      ]),
    ).toEqual([
      ['10', 'open', 2],
      ['12', 'closed', 0],
      ['11', 'closed', 1],
    ]);
    expect(data[0]).toMatchObject({
      title: 'Bridge 100%',
      routeId: 'canonical#1',
      source: 'govtool',
      proposalId: '10',
    });
    expect(data[1].title).toBe('Bridge 1000');
    expect(JSON.stringify(data)).not.toContain('private-drep-key');
  });

  it('applies title, role, owner, linked and status filters without weakening them', async () => {
    expect(
      (await provider.list({ q: 'bridge 100%', order: 'answers', role: '0' }))
        .data,
    ).toHaveLength(1);
    expect(
      (await provider.list({ order: 'newest', status: 'closed' })).data.map(
        (row) => row.proposalId,
      ),
    ).toEqual(['12', '11']);
    for (const filters of [
      { role: '1' as const },
      { status: 'sealed' as const },
      { linked: 'true' as const },
      { mine: 'true' as const },
    ]) {
      expect(
        (await provider.list({ ...filters, order: 'closing' })).data,
      ).toEqual([]);
    }
  });

  it('returns a proposal target and only unweighted registry aggregates, not final results', async () => {
    await expect(provider.read('10')).resolves.toMatchObject({
      proposalId: '10',
    });
    expect(provider.answer(await provider.read('10'))).toBe(
      '/cardano-governance-proposals/canonical%231#poll-response-title',
    );
    await expect(provider.tally('11')).resolves.toEqual({
      kind: 'registry',
      yes: 1,
      no: 0,
    });
    await expect(provider.tally('12')).resolves.toEqual({
      kind: 'registry',
      yes: 0,
      no: 0,
    });
    await expect(provider.read('13')).rejects.toMatchObject({ status: 404 });
    await expect(provider.read('14')).rejects.toMatchObject({ status: 404 });
  });

  it('serves validated public GET routes without caching or mutations', async () => {
    const api = request(app.getHttpServer() as Parameters<typeof request>[0]);
    await api
      .get('/surveys/govtool?status=open')
      .expect(200)
      .expect('Cache-Control', 'no-store')
      .expect(({ body }) => {
        expect((body as { data: unknown }).data).toHaveLength(1);
      });
    await api
      .get('/surveys/govtool/proposals/10')
      .expect(200)
      .expect(({ body }) => {
        expect((body as { answerPath: unknown }).answerPath).toBe(
          '/cardano-governance-proposals/canonical%231#poll-response-title',
        );
      });
    await api
      .get('/surveys/govtool/proposals/11/tally')
      .expect(200, { kind: 'registry', yes: 1, no: 0 });
    await api.get('/surveys/govtool/proposals/010').expect(400);
    await api.get('/surveys/govtool?source=cip179').expect(400);
    await api.post('/surveys/govtool/proposals/10').expect(404);
  });

  it('uses stable numeric keyset pagination', async () => {
    await db.query(`INSERT INTO budget_poll_registry
      SELECT (n+1000)::text,n::text,'r2',true,true FROM generate_series(100,204) n`);
    const first = await provider.list({ order: 'newest' });
    expect(first.data).toHaveLength(100);
    expect(first.data[0].pollId).toBe('204');
    expect(first.next_cursor).not.toBeNull();
    const second = await provider.list({
      order: 'newest',
      after: first.next_cursor ?? undefined,
    });
    expect(second.data).toHaveLength(8);
    expect(second.data[0].pollId).toBe('104');
    expect(second.next_cursor).toBeNull();
    await expect(
      provider.list({
        order: 'answers',
        after: first.next_cursor ?? undefined,
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
