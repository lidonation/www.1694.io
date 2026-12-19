import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { CycleProposalLists1796202000000 } from '../migrations/1796202000000-CycleProposalLists';
import { BudgetCycleSnapshots1796217000000 } from '../migrations/1796217000000-BudgetCycleSnapshots';
import { BudgetCloseFromGateway1796425500000 } from '../migrations/1796425500000-BudgetCloseFromGateway';
import { BudgetUpstreamStorage1797001009000 } from '../migrations/1797001009000-BudgetUpstreamStorage';
import { BudgetUpstreamVoterSync1797001010000 } from '../migrations/1797001010000-BudgetUpstreamVoterSync';
import { BudgetUpstreamFreeze1797001012000 } from '../migrations/1797001012000-BudgetUpstreamFreeze';
import { FrozenIntersectCycles1797001015000 } from '../migrations/1797001015000-FrozenIntersectCycles';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { ActionsProposalsController } from './actions-proposals.controller';
import { ActionsProposalsService } from './actions-proposals.service';
import { BudgetBallotVotersController } from './budget-ballot-voters.controller';
import { EkklesiaResultsReader } from './ekklesia-results.reader';

vi.mock('../drep/gateway-drep-names', () => ({
  gatewayDrepNames: () => Promise.resolve(new Map()),
}));

type Voter = {
  drepId: string | null;
  label: string;
  votes: string[];
  votingPower: string | null;
};

// The real frozen 2025 and 2026 Intersect records, loaded by their migration.
const url = process.env.FUNDING_TEST_DATABASE_URL;
describe.skipIf(!url)('budget ballot voters on the frozen record', () => {
  const schema = `voters_${randomUUID().replaceAll('-', '')}`;
  let admin: DataSource, db: DataSource, app: INestApplication;
  const http = () => request(app.getHttpServer());

  async function allVoters(id: string) {
    const voters: Voter[] = [];
    for (let page = 1; ; page++) {
      const { body } = await http()
        .get(
          `/actions-proposals/${id}/budget-ballot-voters?page=${page}&pageSize=50`,
        )
        .expect(200);
      voters.push(...(body.items as Voter[]));
      if (page >= body.meta.totalPages) return { voters, body };
    }
  }

  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      schema,
      extra: { options: `-c search_path=${schema}` },
      migrations: [
        FundingGroups1796175000000,
        CycleProposalLists1796202000000,
        BudgetCycleSnapshots1796217000000,
        BudgetCloseFromGateway1796425500000,
        BudgetUpstreamStorage1797001009000,
        BudgetUpstreamVoterSync1797001010000,
        BudgetUpstreamFreeze1797001012000,
        FrozenIntersectCycles1797001015000,
      ],
    }).initialize();
    await db.runMigrations();
    const module = await Test.createTestingModule({
      controllers: [ActionsProposalsController, BudgetBallotVotersController],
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
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await db?.destroy();
    if (admin?.isInitialized) {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.destroy();
    }
  });

  test('a 2025 proposal lists legacy-final voters by power, highest first', async () => {
    const [{ id }] = await db.query<{ id: string }[]>(
      `SELECT proposal_id AS id FROM budget_upstream_voter_vote
      WHERE cycle_slug = '2025-cardano-budget'
      GROUP BY proposal_id ORDER BY count(*) DESC, proposal_id LIMIT 1`,
    );
    const { voters, body } = await allVoters(id);
    expect(body.resultState).toBe('historical-final');
    expect(voters.length).toBe(body.meta.totalItems);
    expect(voters.length).toBeGreaterThan(50);
    const powers = voters
      .map(({ votingPower }) => votingPower)
      .filter((power): power is string => power !== null)
      .map(BigInt);
    expect(powers).toEqual(
      [...powers].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0)),
    );
    for (const voter of voters)
      if (voter.drepId) expect(voter.drepId).toMatch(/^drep1[a-z0-9]+$/);
      else expect(voter.label).not.toMatch(/^(id|hex):/);
  });

  test('2026 proposal 6a1512d73ea9a75799cf8f0b shows all 19 reported Abstain voters while the certified tally keeps 18', async () => {
    const id = '6a1512d73ea9a75799cf8f0b';
    const { voters, body } = await allVoters(id);
    expect(body.resultState).toBe('certified');
    expect(
      voters.filter(({ votes }) => votes.includes('Abstain')),
    ).toHaveLength(19);
    const { body: tally } = await http()
      .get(`/actions-proposals/${id}/poll/tally`)
      .expect(200);
    expect(
      tally.options.find(({ label }: { label: string }) => label === 'Abstain')
        .count,
    ).toBe(18);
  });

  test('an unknown proposal is 404', async () => {
    await http()
      .get(`/actions-proposals/${'f'.repeat(24)}/budget-ballot-voters`)
      .expect(404);
  });
});
