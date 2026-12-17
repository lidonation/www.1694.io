import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { BudgetUpstreamVoterSync1797001010000 } from '../migrations/1797001010000-BudgetUpstreamVoterSync';
import { ActionsProposalsController } from './actions-proposals.controller';
import { ActionsProposalsService } from './actions-proposals.service';
import { DrepBudgetBallotsController } from './drep-budget-ballots.controller';
import { EkklesiaResultsReader } from './ekklesia-results.reader';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { bech32 } from 'bech32';

const url = process.env.FUNDING_TEST_DATABASE_URL;
describe.skipIf(!url)('local Ekklesia routes', () => {
  const schema = `results_${randomUUID().replaceAll('-', '')}`;
  const hash = 'ab'.repeat(28);
  const drep = bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(`22${hash}`, 'hex')),
  );
  const moduleId = 'c'.repeat(24);
  const shortId = 'b'.repeat(24);
  let admin: DataSource, db: DataSource, app: INestApplication;

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    const runner = db.createQueryRunner();
    try {
      await new FundingGroups1796175000000().up(runner);
      await new BudgetUpstreamStorage1797001009000().up(runner);
      await new BudgetUpstreamVoterSync1797001010000().up(runner);
    } finally {
      await runner.release();
    }
    for (const [year, cycle, ballotId, id] of [
      [2025, '2025-cardano-budget', 'ballot2025', 'a'.repeat(24)],
      [2026, 'cardano-budget-2026', 'ballot2026', shortId],
    ] as const) {
      await db.query(
        `INSERT INTO budget_upstream_source (group_slug,cycle_slug,ballot_id,ballot_voting,etags)
        VALUES ('intersect',$1,$2,$3,$4)`,
        [
          cycle,
          ballotId,
          {
            start: `${year}-05-26T12:00:00.000Z`,
            end: `${year}-06-12T12:00:00.000Z`,
          },
          {
            ballot: {
              fixture: {
                data: { _id: ballotId, title: `Budget ballot ${year}` },
              },
            },
          },
        ],
      );
      await db.query(
        `INSERT INTO budget_upstream_proposal (group_slug,cycle_slug,ballot_proposal_id,module_proposal_id,payload,read_at)
        VALUES ('intersect',$1,$2,$3,$4,now())`,
        [
          cycle,
          id,
          year === 2026 ? moduleId : null,
          { ballot: { title: `Proposal ${year}`, status: 'active' } },
        ],
      );
      await db.query(
        `INSERT INTO budget_upstream_voter_vote (group_slug,cycle_slug,ballot_id,drep_id,proposal_id,vote,voting_power,read_at)
        VALUES ('intersect',$1,$2,$3,$4,$5,9007199254740993,now())`,
        [
          cycle,
          ballotId,
          `hex:${hash}`,
          id,
          JSON.stringify([{ id: 'abstain', label: 'Abstain' }]),
        ],
      );
      await db.query(
        `INSERT INTO budget_upstream_result (group_slug,cycle_slug,ballot_proposal_id,state,options,participation,certified_at,certified_snapshot_id,certified_version,read_at)
        VALUES ('intersect',$1,$2,$3,$4,'{}',$5,$6,$7,now())`,
        [
          cycle,
          id,
          year === 2026 ? 'certified' : 'live',
          {
            results: [
              { label: 'Abstain', count: 1, votingPower: '9007199254740993' },
            ],
            source: year === 2025 ? 'final' : 'certified',
          },
          year === 2026 ? '2026-06-19T15:47:55.674Z' : null,
          year === 2026 ? 'snapshot' : null,
          year === 2026 ? 1 : null,
        ],
      );
      if (year === 2026)
        await db.query(
          `UPDATE budget_upstream_source SET frozen_at = now() WHERE group_slug = 'intersect' AND cycle_slug = $1`,
          [cycle],
        );
    }
    const module = await Test.createTestingModule({
      controllers: [ActionsProposalsController, DrepBudgetBallotsController],
      providers: [
        {
          provide: EkklesiaResultsReader,
          useValue: new EkklesiaResultsReader(db),
        },
        ActionsProposalsService,
        { provide: ConfigService, useValue: new ConfigService() },
        { provide: HttpService, useValue: {} },
      ],
    }).compile();
    app = module.createNestApplication();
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

  test('returns two newest-first groups with exact captured power and no upstream dependency', async () => {
    const { body } = await request(app.getHttpServer())
      .get(`/dreps/${drep}/budget-ballot-votes`)
      .expect(200);
    expect(body).toMatchObject([
      {
        title: 'Budget ballot 2026',
        startsAt: '2026-05-26T12:00:00.000Z',
        votingPower: '9007199254740993',
        proposals: [
          { id: moduleId, votes: ['Abstain'], resultState: 'certified' },
        ],
      },
      {
        title: 'Budget ballot 2025',
        proposals: [{ id: 'a'.repeat(24), resultState: 'historical-final' }],
      },
    ]);
    expect(body[0].cycleHref).toBe(
      '/cardano-governance-proposals?group=intersect&cycle=cardano-budget-2026',
    );
    await request(app.getHttpServer())
      .get('/dreps/drep-unknown/budget-ballot-votes')
      .expect(200, []);
  });

  test.each([shortId, moduleId])(
    'resolves %s to the same sealed certified result',
    async (id) => {
      const { body } = await request(app.getHttpServer())
        .get(`/actions-proposals/${id}/poll/tally`)
        .expect(200);
      expect(body).toMatchObject({
        proposalId: id,
        source: 'ekklesia',
        state: 'certified',
        certifiedAt: '2026-06-19T15:47:55.674Z',
        threshold: { met: null },
      });
      await request(app.getHttpServer())
        .get(`/actions-proposals/${'f'.repeat(24)}/poll/tally`)
        .expect(404);
    },
  );
});
