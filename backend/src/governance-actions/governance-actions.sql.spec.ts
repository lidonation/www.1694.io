import type { Server } from 'node:http';
import type { GovernanceActionsPage } from './governance-actions.types';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { DataSource, type QueryRunner } from 'typeorm';
import request from 'supertest';
import { GovernanceService } from 'src/governance/governance.service';
import { GovernanceActionRecordService } from './governance-action-record.service';
import { GovernanceActionsController } from './governance-actions.controller';
import { GovernanceActionsService } from './governance-actions.service';
import { governanceActionsQuerySchema } from './governance-actions.schemas';
import { createValidationTestApp } from '../../test/helpers/validation-test-app';

const url =
  process.env.GOVERNANCE_ACTIONS_TEST_DATABASE_URL ??
  process.env.METRICS_TEST_DATABASE_URL;
describe.skipIf(!url)(
  'governance actions list (disposable PostgreSQL + HTTP)',
  () => {
    let db: DataSource;
    let runner: QueryRunner;
    let service: GovernanceActionsService;
    let app: INestApplication;
    const epoch = vi.fn((): Promise<number | null> => Promise.resolve(100));
    const list = (query: Record<string, unknown> = {}) =>
      service.list(governanceActionsQuerySchema.parse(query));
    const add = async (id: string, values: Record<string, unknown> = {}) => {
      const row: Record<string, unknown> = {
        id,
        tx_hash: id.padEnd(64, '0'),
        cert_index: 0,
        governance_type: 'info_action',
        block_time: '2026-01-01T12:00:00Z',
        submission_epoch: 90,
        expiration_epoch: 103,
        ...values,
      };
      await runner.query(
        `INSERT INTO proposals(${Object.keys(row).join(',')}) VALUES (${Object.keys(
          row,
        )
          .map((_, i) => `$${i + 1}`)
          .join(',')})`,
        Object.values(row),
      );
    };
    beforeAll(async () => {
      db = await new DataSource({ type: 'postgres', url }).initialize();
      runner = db.createQueryRunner();
      await runner.connect();
      await runner.query(`CREATE TEMP TABLE proposals(id text PRIMARY KEY, tx_hash text, cert_index integer, governance_type text, block_time timestamptz, submission_epoch integer, expiration_epoch integer, ratified_epoch integer, enacted_epoch integer, expired_epoch integer, dropped_epoch integer, withdrawal_total_lovelace bigint, updated_at timestamptz DEFAULT now());
      CREATE TEMP TABLE proposal_metadata(proposal_id text PRIMARY KEY, json_metadata jsonb, error jsonb, anchor_check text);
      CREATE TEMP TABLE governance_epochs(epoch_no integer PRIMARY KEY, start_time timestamptz, end_time timestamptz);
      CREATE TEMP TABLE cardano_sync_completion(scope text PRIMARY KEY, epoch integer, finished_at timestamptz);
      CREATE TEMP TABLE funding_groups(slug text PRIMARY KEY, record jsonb);
      CREATE TEMP TABLE funding_cycles(group_slug text, slug text, record jsonb);
      CREATE TEMP TABLE funding_cycle_actions(group_slug text, cycle_slug text, action_id text);`);
      service = new GovernanceActionsService(
        {
          query: <T>(sql: string, params?: unknown[]) =>
            runner.query(sql, params) as Promise<T>,
        } as DataSource,
        { getChainEpoch: epoch } as unknown as GovernanceService,
      );
      app = await createValidationTestApp(GovernanceActionsController, [
        { provide: GovernanceActionsService, useValue: service },
        { provide: GovernanceActionRecordService, useValue: {} },
      ]);
    });
    beforeEach(async () => {
      epoch.mockResolvedValue(100);
      await runner.query(`TRUNCATE proposals, proposal_metadata, governance_epochs, cardano_sync_completion, funding_groups, funding_cycles, funding_cycle_actions;
      INSERT INTO governance_epochs SELECT e, '2026-01-01T00:00:00Z'::timestamptz + (e-90)*interval '5 days', '2026-01-06T00:00:00Z'::timestamptz + (e-90)*interval '5 days' FROM generate_series(90,103) e;
      INSERT INTO cardano_sync_completion VALUES ('proposals-sync:all',98,'2026-01-20T00:00:00Z');`);
    });
    afterAll(async () => {
      await app?.close();
      await runner?.release();
      if (db?.isInitialized) await db.destroy();
    });

    it('pages ten with stable identity tie breaks and keeps total on empty/out-of-range pages', async () => {
      for (let n = 0; n < 23; n++)
        await add(`gov_action${String(n).padStart(2, '0')}`);
      const first = await list();
      const second = await list({ page: 2 });
      expect(first).toMatchObject({
        totalItems: 23,
        currentPage: 1,
        itemsPerPage: 10,
        totalPages: 3,
      });
      expect(first.data).toHaveLength(10);
      expect(second.data).toHaveLength(10);
      expect(
        new Set([...first.data, ...second.data].map((r) => r.id)).size,
      ).toBe(20);
      expect(await list({ page: 4 })).toMatchObject({
        data: [],
        totalItems: 23,
        currentPage: 4,
      });
      await runner.query('TRUNCATE proposals');
      expect(await list()).toMatchObject({
        data: [],
        totalItems: 0,
        totalPages: 0,
      });
    });
    it('searches title (plain/@value), ID and hash literally, tolerating unreadable metadata', async () => {
      await add('gov_action1ab', { tx_hash: 'f'.repeat(64) });
      await add('unreadable');
      await add('wrapped');
      await runner.query(
        `INSERT INTO proposal_metadata VALUES ('gov_action1ab','{"body":{"title":"Treasury 100%_Plan"}}',null,'match'),('unreadable',null,'{"error":"no"}','unreachable'),('wrapped','{"body":{"title":{"@value":"Wrapped title"}}}',null,'match')`,
      );
      for (const q of ['treasury', 'gov_ACTION1ab', 'fff', '100%_', 'Plan'])
        expect((await list({ q })).data.map((r) => r.id)).toEqual([
          'gov_action1ab',
        ]);
      expect((await list({ q: 'wrapped title' })).data[0].title).toBe(
        'Wrapped title',
      );
      expect((await list({ q: "' OR true --" })).totalItems).toBe(0);
      expect((await list({ q: 'unreadable' })).data[0].title).toBeNull();
      await runner.query(
        `UPDATE proposal_metadata SET json_metadata='{"body":{"title":{"bad":1}}}' WHERE proposal_id='unreadable'`,
      );
      expect((await list({ q: 'bad' })).totalItems).toBe(0);
      await runner.query(
        `UPDATE proposal_metadata SET json_metadata='{"body":{"title":"Untrusted title"}}', error=null, anchor_check='mismatch' WHERE proposal_id='unreadable'`,
      );
      expect((await list({ q: 'untrusted' })).totalItems).toBe(0);
      expect((await list({ q: 'unreadable' })).data[0].title).toBeNull();
      await runner.query(
        `UPDATE proposal_metadata SET anchor_check='match', error='{"fetch":"failed"}' WHERE proposal_id='unreadable'`,
      );
      expect((await list({ q: 'untrusted' })).totalItems).toBe(0);
    });
    it('uses the same lifecycle for filters, total and returned status with boundary and precedence', async () => {
      await add('voting', { expiration_epoch: 100 });
      await add('elapsed', { expiration_epoch: 99 });
      await add('all-terminal', {
        enacted_epoch: 97,
        ratified_epoch: 96,
        expired_epoch: 95,
        dropped_epoch: 94,
      });
      await add('ratified', { ratified_epoch: 98, expired_epoch: 97 });
      await add('explicit-expired', { expired_epoch: 99, dropped_epoch: 98 });
      await add('dropped', { dropped_epoch: 99 });
      for (const [status, ids] of Object.entries({
        voting: ['voting'],
        enacted: ['all-terminal'],
        ratified: ['ratified'],
        expired: ['elapsed', 'explicit-expired'],
        dropped: ['dropped'],
      })) {
        const page = await list({ status });
        expect(page.totalItems).toBe(ids.length);
        expect(page.data.map((r) => r.id).sort()).toEqual(ids.sort());
        expect(page.data.every((r) => r.status === status)).toBe(true);
        for (const row of page.data) {
          const expected = {
            voting: 100,
            'all-terminal': 97,
            ratified: 98,
            elapsed: 99,
            'explicit-expired': 99,
            dropped: 99,
          }[row.id];
          expect(row.statusEpoch).toBe(expected);
          expect(row.statusDate).not.toBeNull();
        }
      }
      expect((await list({ status: 'enacted' })).data[0]).toMatchObject({
        statusEpoch: 97,
        statusDate: '2026-02-05T00:00:00.000Z',
      });
      const expired = (await list({ status: 'expired' })).data;
      // An elapsed expiry takes effect when voting ends, never before the shown deadline.
      expect(expired.find((r) => r.id === 'elapsed')?.statusDate).toBe(
        '2026-02-20T00:00:00.000Z',
      );
      expect(expired.find((r) => r.id === 'explicit-expired')?.statusDate).toBe(
        '2026-02-15T00:00:00.000Z',
      );
      epoch.mockResolvedValue(99);
      expect((await list({ status: 'voting' })).totalItems).toBe(2);
      epoch.mockResolvedValue(null);
      expect((await list()).chainEpoch).toBeNull();
      expect((await list()).stale).toBeNull();
      expect((await list({ status: 'voting' })).totalItems).toBe(2);
    });
    it('maps all seven types, combines type/status/search, and never uses type as free-text', async () => {
      const types = {
        'treasury-withdrawal': 'treasury_withdrawals',
        'parameter-change': 'parameter_change',
        'hard-fork': 'hard_fork_initiation',
        'committee-update': 'new_committee',
        'new-constitution': 'new_constitution',
        'no-confidence': 'no_confidence',
        info: 'info_action',
      };
      for (const [type, stored] of Object.entries(types)) {
        await add(type, { governance_type: stored });
        const result = await list({ type, status: 'voting', q: type });
        expect(result.totalItems).toBe(1);
        expect(result.data[0].type).toBe(type);
      }
      expect((await list({ q: 'treasury_withdrawals' })).totalItems).toBe(0);
    });
    it('sorts submission oldest/newest with nulls last; ending prioritizes voting expiry', async () => {
      await add('old', { block_time: '2025-01-01Z', expiration_epoch: 102 });
      await add('new', { block_time: '2026-02-01Z', expiration_epoch: 100 });
      await add('null', { block_time: null, expiration_epoch: null });
      await add('terminal', { enacted_epoch: 99, expiration_epoch: 90 });
      expect((await list({ sort: 'oldest' })).data.map((r) => r.id)).toEqual([
        'old',
        'terminal',
        'new',
        'null',
      ]);
      expect((await list({ sort: 'newest' })).data.map((r) => r.id)).toEqual([
        'new',
        'terminal',
        'old',
        'null',
      ]);
      expect((await list({ sort: 'ending' })).data.map((r) => r.id)).toEqual([
        'new',
        'old',
        'null',
        'terminal',
      ]);
    });
    it('sorts exact treasury totals descending before other types, nulls last within each group', async () => {
      await add('large', {
        governance_type: 'treasury_withdrawals',
        withdrawal_total_lovelace: '9007199254740993',
      });
      await add('small', {
        governance_type: 'treasury_withdrawals',
        withdrawal_total_lovelace: '9007199254740992',
      });
      await add('unknown', {
        governance_type: 'treasury_withdrawals',
        withdrawal_total_lovelace: null,
      });
      await add('other', { withdrawal_total_lovelace: '9223372036854775807' });
      const result = await list({ sort: 'withdrawal' });
      expect(result.data.map((r) => r.id)).toEqual([
        'large',
        'small',
        'unknown',
        'other',
      ]);
      expect(result.data[0].withdrawalTotalLovelace).toBe('9007199254740993');
      expect(result.data[3].withdrawalTotalLovelace).toBeNull();
    });
    it('returns identity and stored dates, never estimates missing expiry dates or group links', async () => {
      await add('gov_action1id', {
        tx_hash: 'a'.repeat(64),
        cert_index: 4,
        expiration_epoch: 104,
      });
      const row = (await list()).data[0];
      expect(row).toMatchObject({
        id: 'gov_action1id',
        txHash: 'a'.repeat(64),
        certIndex: 4,
        title: null,
        type: 'info',
        status: 'voting',
        submissionEpoch: 90,
        submissionDate: '2026-01-01T12:00:00.000Z',
        statusEpoch: 104,
        statusDate: null,
        expirationEpoch: 104,
        expirationDate: null,
        group: null,
        cycle: null,
        isMandate: null,
      });
      await runner.query(`UPDATE proposals SET expiration_epoch=103`);
      expect((await list()).data[0].expirationDate).toBe(
        '2026-03-12T00:00:00.000Z',
      );
      await runner.query(`UPDATE proposals SET enacted_epoch=99`);
      expect((await list()).data[0]).toMatchObject({
        expirationEpoch: null,
        expirationDate: null,
      });
    });
    it('reads curated hash#index group/cycle/mandate and refuses ambiguous associations', async () => {
      await add('cip129', { tx_hash: 'a'.repeat(64) });
      await runner.query(
        `INSERT INTO funding_groups VALUES ('g','{"name":"Group"}')`,
      );
      await runner.query(
        `INSERT INTO funding_cycles VALUES ('g','c', $1::jsonb)`,
        [
          JSON.stringify({
            label: 'Their own cycle',
            mandateActionId: 'a'.repeat(64) + '#0',
          }),
        ],
      );
      await runner.query(
        `INSERT INTO funding_cycle_actions VALUES ('g','c',$1)`,
        ['a'.repeat(64) + '#0'],
      );
      expect((await list()).data[0]).toMatchObject({
        group: { slug: 'g', name: 'Group' },
        cycle: { slug: 'c', label: 'Their own cycle' },
        isMandate: true,
      });
      await runner.query(
        `UPDATE funding_cycles SET record=record || '{"mandateActionId":null}'`,
      );
      expect((await list()).data[0].isMandate).toBe(false);
      await runner.query(
        `INSERT INTO funding_cycles VALUES ('g','other','{"label":"Other"}')`,
      );
      await runner.query(
        `INSERT INTO funding_cycle_actions VALUES ('g','other',$1)`,
        ['a'.repeat(64) + '#0'],
      );
      expect((await list()).data[0]).toMatchObject({
        group: null,
        cycle: null,
        isMandate: null,
      });
      expect((await list()).totalItems).toBe(1);
    });
    it('freshness uses only successful full-sync completion, with stale at three not two epochs', async () => {
      await add('a');
      expect(await list()).toMatchObject({
        updatedAt: '2026-01-20T00:00:00.000Z',
        epoch: 98,
        chainEpoch: 100,
        stale: false,
      });
      await runner.query(
        `UPDATE cardano_sync_completion SET epoch=97; INSERT INTO cardano_sync_completion VALUES ('proposals-sync:facts-backfill',100,now()); UPDATE proposals SET updated_at=now()`,
      );
      expect(await list()).toMatchObject({
        epoch: 97,
        stale: true,
        updatedAt: '2026-01-20T00:00:00.000Z',
      });
      await runner.query(
        `DELETE FROM cardano_sync_completion WHERE scope='proposals-sync:all'`,
      );
      expect(await list()).toMatchObject({
        updatedAt: null,
        epoch: null,
        stale: null,
      });
      await runner.query(
        `INSERT INTO cardano_sync_completion VALUES ('proposals-sync:all',101,now())`,
      );
      expect((await list()).stale).toBeNull();
    });
    it('validates at HTTP boundary and serializes the real SQL answer', async () => {
      await add('a');
      const response = await request(app.getHttpServer() as Server)
        .get('/governance-actions')
        .expect(200);
      expect(response.body).toMatchObject({
        totalItems: 1,
        itemsPerPage: 10,
        chainEpoch: 100,
        stale: false,
      });
      expect((response.body as GovernanceActionsPage).data[0].id).toBe('a');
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
