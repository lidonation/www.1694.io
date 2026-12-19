import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { BudgetUpstreamVoterSync1797001010000 } from '../migrations/1797001010000-BudgetUpstreamVoterSync';
import { ActionsProposalsController } from './actions-proposals.controller';
import { ActionsProposalsService } from './actions-proposals.service';
import { DrepBudgetBallotsController } from './drep-budget-ballots.controller';
import { BudgetBallotVotersController } from './budget-ballot-voters.controller';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { EkklesiaResultsReader } from './ekklesia-results.reader';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { bech32 } from 'bech32';

const names = vi.hoisted(() => ({
  read: vi.fn(() => Promise.resolve(new Map<string, string | null>())),
}));
vi.mock('../drep/gateway-drep-names', () => ({
  gatewayDrepNames: names.read,
}));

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
    // The 2026 cycle is frozen, so extra voters and proposals go in 2025.
    await db.query(
      `INSERT INTO budget_upstream_voter_vote (group_slug,cycle_slug,ballot_id,drep_id,proposal_id,vote,voting_power,read_at)
      VALUES ('intersect','2025-cardano-budget','ballot2025','id:legacy-alias',$1,$2,5,now()),
        ('intersect','2025-cardano-budget','ballot2025',$3,$1,$4,NULL,now())`,
      [
        'a'.repeat(24),
        JSON.stringify([{ id: 'yes', label: 'Yes' }]),
        `hex:${'cd'.repeat(28)}`,
        JSON.stringify([{ id: 'no', label: 'No' }]),
      ],
    );
    await db.query(
      `INSERT INTO budget_upstream_proposal (group_slug,cycle_slug,ballot_proposal_id,payload,read_at)
      VALUES ('intersect','2025-cardano-budget',$1,$2,now()), ('intersect','2025-cardano-budget',$3,$4,now())`,
      [
        'd'.repeat(24),
        { draft: true, ballot: { title: 'Draft' } },
        'e'.repeat(24),
        { ballot: { title: 'Nobody voted', status: 'active' } },
      ],
    );
    const module = await Test.createTestingModule({
      controllers: [
        ActionsProposalsController,
        DrepBudgetBallotsController,
        BudgetBallotVotersController,
      ],
      providers: [
        {
          provide: EkklesiaResultsReader,
          useValue: new EkklesiaResultsReader(db),
        },
        ActionsProposalsService,
        { provide: ConfigService, useValue: new ConfigService() },
        { provide: HttpService, useValue: {} },
        { provide: BlockfrostService, useValue: {} },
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

  test.each([shortId, moduleId])(
    'lists the certified 2026 voters for %s from the sealed record',
    async (id) => {
      names.read.mockResolvedValueOnce(new Map([[drep, 'Alice']]));
      const { body } = await request(app.getHttpServer())
        .get(`/actions-proposals/${id}/budget-ballot-voters`)
        .expect(200);
      expect(body).toEqual({
        proposalId: id,
        resultState: 'certified',
        items: [
          {
            drepId: drep,
            label: drep,
            name: 'Alice',
            votes: ['Abstain'],
            votingPower: '9007199254740993',
          },
        ],
        meta: {
          totalItems: 1,
          currentPage: 1,
          itemsPerPage: 10,
          totalPages: 1,
        },
      });
    },
  );

  test('sorts 2025 voters by power, pages them and keeps an undecoded alias unlinked', async () => {
    names.read.mockRejectedValueOnce(new Error('gateway down'));
    const id = 'a'.repeat(24);
    const { body } = await request(app.getHttpServer())
      .get(`/actions-proposals/${id}/budget-ballot-voters?pageSize=2`)
      .expect(200);
    expect(body.resultState).toBe('historical-final');
    expect(body.meta).toEqual({
      totalItems: 3,
      currentPage: 1,
      itemsPerPage: 2,
      totalPages: 2,
    });
    expect(body.items).toEqual([
      expect.objectContaining({
        drepId: drep,
        votingPower: '9007199254740993',
        name: null,
      }),
      {
        drepId: null,
        label: 'legacy-alias',
        name: null,
        votes: ['Yes'],
        votingPower: '5',
      },
    ]);
    const next = await request(app.getHttpServer())
      .get(`/actions-proposals/${id}/budget-ballot-voters?page=2&pageSize=2`)
      .expect(200);
    expect(next.body.items).toEqual([
      expect.objectContaining({ votes: ['No'], votingPower: null }),
    ]);
    expect(next.body.items[0].drepId).toMatch(/^drep1/);
  });

  test('returns an empty page for a proposal nobody voted on and 404 for draft or unknown ones', async () => {
    const { body } = await request(app.getHttpServer())
      .get(`/actions-proposals/${'e'.repeat(24)}/budget-ballot-voters`)
      .expect(200);
    expect(body.items).toEqual([]);
    expect(body.meta.totalItems).toBe(0);
    for (const id of ['d'.repeat(24), 'f'.repeat(24)])
      await request(app.getHttpServer())
        .get(`/actions-proposals/${id}/budget-ballot-voters`)
        .expect(404);
  });
});
