import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { of } from 'rxjs';
import { FundingGroups1796175000000 } from '../migrations/1796175000000-FundingGroups';
import { CycleProposalLists1796202000000 } from '../migrations/1796202000000-CycleProposalLists';
import { ProposalDetails1796210400000 } from '../migrations/1796210400000-ProposalDetails';
import { FundingGroupsService } from '../funding-groups/funding-groups.service';
import { CycleMandateService } from '../funding-groups/cycle-mandate.service';
import { ProposalRecordService } from './proposal-record.service';
import { ActionsProposalsService } from './actions-proposals.service';
import { ActionsProposalsController } from './actions-proposals.controller';
import { proposalDetailInputSchema } from './proposal-detail.contract';
import details from '../funding-groups/data/proposal-details-2026-11-19.json';
import lists from '../funding-groups/data/proposal-lists-2026-11-19.json';

const url = process.env.FUNDING_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'proposal records: PostgreSQL migration, lookup and public HTTP (#372)',
  () => {
    const schema = `detail_${randomUUID().replaceAll('-', '')}`;
    let admin: DataSource,
      db: DataSource,
      app: INestApplication,
      records: ProposalRecordService;
    const actions = {
      getProposalById: vi.fn((id: string) =>
        Promise.resolve({
          id: `canonical:${id}`,
          actionRef: id,
          governanceType: 'treasury_withdrawals',
          tallies: [
            { body: 'drep', yes: 7 },
            { body: 'committee', yes: 5 },
          ],
        }),
      ),
    };
    const http = {
      get: vi.fn().mockReturnValue(
        of({
          data: {
            data: { id: 'legacy', body: '**source** <b>not rendered</b>' },
          },
        }),
      ),
    };
    beforeAll(async () => {
      admin = await new DataSource({ type: 'postgres', url }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url,
        extra: { options: `-c search_path=${schema}` },
      }).initialize();
      const r = db.createQueryRunner();
      await r.connect();
      await r.startTransaction();
      try {
        await new FundingGroups1796175000000().up(r);
        await new CycleProposalLists1796202000000().up(r);
        await new ProposalDetails1796210400000().up(r);
        await new ProposalDetails1796210400000().up(r);
        await r.commitTransaction();
      } catch (error) {
        await r.rollbackTransaction();
        throw error;
      } finally {
        await r.release();
      }
      const groups = new FundingGroupsService(db);
      records = new ProposalRecordService(
        db,
        groups,
        actions as never,
        new CycleMandateService(actions as never),
      );
      const service = new ActionsProposalsService(
        { get: () => 'http://source' } as never,
        http as never,
        undefined,
        undefined,
        records,
      );
      const module = await Test.createTestingModule({
        controllers: [ActionsProposalsController],
        providers: [{ provide: ActionsProposalsService, useValue: service }],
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
    it('every imported financial record validates without an invented stablecoin milestone count', () => {
      expect(details).toHaveLength(50);
      for (const row of details)
        expect(() => proposalDetailInputSchema.parse(row.detail)).not.toThrow();
      const stable = details.filter((r) =>
        r.detail.contracts.some((c) => c.currency !== 'ADA'),
      );
      expect(stable).toHaveLength(2);
      expect(
        stable.every((r) =>
          r.detail.contracts.every(
            (c) => !('milestones' in c) && !('parts' in c),
          ),
        ),
      ).toBe(true);
    });
    it('one GET resolves its own group/cycle and returns matched contract parts and cycle returns', async () => {
      const id = lists[0].proposalList.rows[0].id;
      const response = await request(app.getHttpServer())
        .get(`/actions-proposals/${encodeURIComponent(id)}`)
        .expect(200);
      expect(response.headers['cache-control']).toBe('public, max-age=60');
      expect(response.body.record).toMatchObject({
        id,
        group: { slug: 'intersect' },
        cycle: { slug: '2025-cardano-budget' },
        distribution: {
          mode: 'ada',
          parts: { paid: 1823371, paused: 338725 },
          matched: true,
        },
        returned: {
          availability: 'not attributable',
          scope: 'cycle',
          figure: { value: 23063600, mark: 'matched' },
        },
        action: { tallies: [{ body: 'drep' }, { body: 'committee' }] },
      });
      expect(http.get).not.toHaveBeenCalled();
    });
    it('source return scope for 2026 stays group-wide; no false zero or fabricated stablecoin progress', async () => {
      const id = lists[1].proposalList.rows[4].id;
      expect(await records.findOne(id)).toMatchObject({
        distribution: {
          mode: 'milestones',
          availability: 'not imported',
          completed: null,
        },
        returned: {
          availability: 'not attributable',
          scope: 'group',
          figure: { value: 23178772 },
        },
      });
    });
    it('a legacy alias selects the same record; quotes and unknown IDs cannot select another row', async () => {
      const row = details[0];
      await db.query(
        `UPDATE funding_cycles SET record=jsonb_set(record,'{proposalList,rows,0,detail,legacyIds}','["legacy-document"]'::jsonb) WHERE group_slug=$1 AND slug=$2`,
        [row.group, row.cycle],
      );
      expect((await records.findOne('legacy-document'))?.id).toBe(row.id);
      expect(await records.findOne("' OR true --")).toBeNull();
      expect(await records.findOne('missing')).toBeNull();
      const answer = await request(app.getHttpServer())
        .get('/actions-proposals/legacy-document')
        .expect(200);
      expect(answer.body.data.body).toBe('**source** <b>not rendered</b>');
      expect(answer.body.record.offchainText.format).toBe('source');
    });
    it('migration replays without duplication and rollback preserves pre-existing list IDs and rows', async () => {
      const before = await db.query(
        `SELECT record->'proposalList'->'rows' AS rows FROM funding_cycles WHERE group_slug=$1 AND slug=$2`,
        [details[0].group, details[0].cycle],
      );
      expect(before[0].rows).toHaveLength(39);
      const r = db.createQueryRunner();
      await r.connect();
      await r.startTransaction();
      try {
        await new ProposalDetails1796210400000().down(r);
        const [after] = await r.query(
          `SELECT record->'proposalList'->'rows' AS rows FROM funding_cycles WHERE group_slug=$1 AND slug=$2`,
          [details[0].group, details[0].cycle],
        );
        expect(after.rows.map((row: { id: string }) => row.id)).toEqual(
          lists[0].proposalList.rows.map((row) => row.id),
        );
        expect(after.rows.every((row: object) => !('detail' in row))).toBe(
          true,
        );
      } finally {
        await r.rollbackTransaction();
        await r.release();
      }
    });
  },
);
