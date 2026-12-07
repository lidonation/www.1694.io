import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { DataSource, type QueryRunner } from 'typeorm';
import request from 'supertest';
import type { GovernanceService } from 'src/governance/governance.service';
import type { GatewayActions } from 'src/governance/gateway-actions';
import { GovernanceActionRecordService } from './governance-action-record.service';
import { GovernanceActionsController } from './governance-actions.controller';
import { GovernanceActionsService } from './governance-actions.service';
import { CURATED_LINKS_SQL } from './governance-actions.sql';
import type { GovernanceActionsPage } from './governance-actions.types';
import { createValidationTestApp } from '../../test/helpers/validation-test-app';

const url =
  process.env.GOVERNANCE_ACTIONS_TEST_DATABASE_URL ??
  process.env.METRICS_TEST_DATABASE_URL;
const ref = (n: number) => `${String(n).repeat(64).slice(0, 64)}#0`;

describe.skipIf(!url)(
  'governance actions list (disposable PostgreSQL + HTTP)',
  () => {
    let db: DataSource;
    let runner: QueryRunner;
    let app: INestApplication;
    beforeAll(async () => {
      db = await new DataSource({ type: 'postgres', url }).initialize();
      runner = db.createQueryRunner();
      await runner.connect();
      await runner.query(`CREATE TEMP TABLE funding_groups(slug text PRIMARY KEY, record jsonb);
      CREATE TEMP TABLE funding_cycles(group_slug text, slug text, record jsonb);
      CREATE TEMP TABLE funding_cycle_actions(group_slug text, cycle_slug text, action_id text);`);
      const gateway = {
        snapshot: () =>
          Promise.resolve({
            actions: [
              {
                id: 'gov_action1',
                tx_hash: ref(1).slice(0, 64),
                cert_index: 0,
                governance_type: 'info_action',
                status: 'voting_open',
                deposit: null,
                return_address: null,
                submitted_epoch: 95,
                submitted_at: '2026-01-01T12:00:00Z',
                expiration: 103,
                ratified_epoch: null,
                enacted_epoch: null,
                dropped_epoch: null,
                expired_epoch: null,
                anchor_url: null,
                anchor_hash: null,
              },
            ],
            byRef: new Map(),
            updatedAt: '2026-01-20T00:00:00.000Z',
            epoch: 100,
          }),
        anchor: () => Promise.resolve({ state: null, document: null }),
        withdrawals: () => Promise.resolve([]),
        epochBounds: () => Promise.resolve(new Map()),
      } as unknown as GatewayActions;
      const service = new GovernanceActionsService(
        {
          query: <T>(sql: string, params?: unknown[]) =>
            runner.query(sql, params) as Promise<T>,
        } as DataSource,
        {
          getChainEpoch: () => Promise.resolve(100),
        } as unknown as GovernanceService,
        gateway,
      );
      app = await createValidationTestApp(GovernanceActionsController, [
        { provide: GovernanceActionsService, useValue: service },
        { provide: GovernanceActionRecordService, useValue: {} },
      ]);
    });
    beforeEach(async () => {
      await runner.query(
        'TRUNCATE funding_groups, funding_cycles, funding_cycle_actions',
      );
    });
    afterAll(async () => {
      await app?.close();
      await runner?.release();
      if (db?.isInitialized) await db.destroy();
    });

    it('returns one curated link per action, none when an action has several', async () => {
      await runner.query(`INSERT INTO funding_groups VALUES ('intersect','{"name":"Intersect"}'),('other','{"name":"Other"}');
        INSERT INTO funding_cycles VALUES ('intersect','2025','{"label":"2025","mandateActionId":"${ref(1)}"}'),('other','one','{"label":"One"}');
        INSERT INTO funding_cycle_actions VALUES ('intersect','2025','${ref(1)}'),('intersect','2025','${ref(2)}'),('other','one','${ref(2)}')`);
      const rows = (await runner.query(CURATED_LINKS_SQL, [
        [ref(1), ref(2), ref(3)],
      ])) as Array<{ action_id: string; link: unknown }>;
      expect(
        Object.fromEntries(rows.map((r) => [r.action_id, r.link])),
      ).toEqual({
        [ref(1)]: {
          group: { slug: 'intersect', name: 'Intersect' },
          cycle: { slug: '2025', label: '2025' },
          isMandate: true,
        },
        [ref(2)]: null,
      });
    });

    it('validates at the HTTP boundary and serializes the gateway answer', async () => {
      const response = await request(app.getHttpServer() as Server)
        .get('/governance-actions')
        .expect(200);
      expect(response.body).toMatchObject({
        totalItems: 1,
        itemsPerPage: 10,
        chainEpoch: 100,
        epoch: 100,
        stale: false,
      });
      expect((response.body as GovernanceActionsPage).data[0].id).toBe(
        'gov_action1',
      );
      for (const query of [
        'type=bad',
        'status=active',
        'sort=bad',
        'page=0',
        'pageSize=101',
        'q=a&q=b',
        'type=info&type=hard-fork',
      ])
        await request(app.getHttpServer() as Server)
          .get(`/governance-actions?${query}`)
          .expect(400);
    });
  },
);
