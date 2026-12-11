import { BudgetPollRegistry1796166000000 } from '../migrations/1796166000000-BudgetPollRegistry';
import { budgetDrepKey } from './budget-identity';
import type { BudgetPollRegistry } from './budget-registry.contract';
import 'reflect-metadata';
import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  afterAll,
  beforeEach,
} from 'vitest';
import { bech32 } from 'bech32';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import type { HttpService } from '@nestjs/axios';
import type { ConfigService } from '@nestjs/config';
import { of, throwError } from 'rxjs';
import { HttpException } from '@nestjs/common';
import { BudgetInteractionService } from './budget-interaction.service';
import { BudgetResponseWeights1796156001000 } from '../migrations/1796156001000-BudgetResponseWeights';
import { Drep } from '../entities/governance/drep.entity';
import type { Signature } from '../entities/signatures.entity';
import type {
  BudgetSessionContext,
  BudgetTally,
} from './budget-interaction.contract';
import type { BudgetRecord } from './budget-upstream';

let gatewayDreps = new Set<string>();
let gatewayDown = false;
const chain = {
  getDRepInfo: vi.fn((id: string) =>
    gatewayDown
      ? Promise.reject(new HttpException('Cardano gateway unavailable', 503))
      : gatewayDreps.has(id)
        ? Promise.resolve({ drep_id: id, amount: '12500001' })
        : Promise.reject(new HttpException('Cardano record not found', 404)),
  ),
};
describe.skipIf(!process.env.BUDGET_TEST_DATABASE_URL)(
  'budget interactions on PostgreSQL',
  () => {
    let db: DataSource, admin: DataSource, service: BudgetInteractionService;
    const schema = `budget_${randomUUID().replaceAll('-', '')}`;
    const session = { id: 1, stakeKey: 'stakeA' } as Signature;
    let rows: BudgetRecord[] = [],
      cycleOpen = true,
      pollOpen = true,
      drep: string | null = 'drepA',
      bindingStake = 'stakeA',
      bindingDrep: string | null = 'drepA',
      snapshot: BudgetTally | null = null,
      govToolTtl = 60000;
    const context: BudgetSessionContext = {
      resolve: async () => ({
        ownedDrepId: drep,
        govTool: {
          stakeKey: bindingStake,
          drepId: bindingDrep,
          accessToken: 'test-token-not-a-credential',
          expiresAt: new Date(Date.now() + govToolTtl),
        },
      }),
    };
    const page = (
      data: BudgetRecord[],
      n = 1,
      total = data.length,
      pageCount = 1,
    ) => ({ data, meta: { pagination: { page: n, pageCount, total } } });
    const http = {
      get: vi.fn(
        (url: string, options: { params: Record<string, unknown> }) => {
          if (url.endsWith('/bd-polls'))
            return of({
              data: page([
                {
                  id: '2',
                  attributes: { bd_proposal_id: '1', is_poll_active: pollOpen },
                },
              ]),
            });
          const n = Number(options.params['pagination[page]']);
          return of({
            data: page(
              rows.slice((n - 1) * 100, n * 100),
              n,
              rows.length,
              Math.ceil(rows.length / 100),
            ),
          });
        },
      ),
      post: vi.fn((url: string, body: { data: Record<string, unknown> }) => {
        const row = {
          id: '10',
          attributes: { ...body.data, bd_poll_id: '2', drep_id: drep },
        };
        rows.push(row);
        return of({ data: { data: row } });
      }),
      put: vi.fn((_url: string, body: { data: Record<string, unknown> }) => {
        rows[0].attributes.vote_result = body.data.vote_result;
        return of({ data: { data: rows[0] } });
      }),
      delete: vi.fn(() => {
        rows = [];
        return of({ data: { data: { id: '10' } } });
      }),
    };
    const registry: BudgetPollRegistry = {
      withCurrent: (proposalId, operation) =>
        db.transaction(async (manager) => {
          await manager.query(
            'SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',
            ['fixture-registry', '1'],
          );
          return operation(
            {
              proposalId: '1',
              pollId: '2',
              open: pollOpen,
              responses: rows
                .filter(
                  (r) =>
                    r.attributes.withdrawn !== true &&
                    r.attributes.status !== 'withdrawn',
                )
                .map((r) => ({
                  id: r.id,
                  drepKey: budgetDrepKey(
                    typeof r.attributes.drep_id === 'string'
                      ? r.attributes.drep_id
                      : '',
                  ),
                  vote: r.attributes.vote_result === true,
                })),
            },
            manager,
            async () => {},
          );
        }),
    };
    beforeAll(async () => {
      admin = await new DataSource({
        type: 'postgres',
        url: process.env.BUDGET_TEST_DATABASE_URL,
      }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url: process.env.BUDGET_TEST_DATABASE_URL,
        entities: [Drep],
        extra: { options: `-c search_path=${schema}` },
      }).initialize();
      await db.query(
        'CREATE TABLE dreps(drep_id text PRIMARY KEY,hex text,voting_power_ada numeric(30,6),metadata jsonb)',
      );
      const runner = db.createQueryRunner();
      await runner.connect();
      try {
        await new BudgetResponseWeights1796156001000().up(runner);
        await new BudgetPollRegistry1796166000000().up(runner);
      } finally {
        await runner.release();
      }
      service = new BudgetInteractionService(
        db,
        http as unknown as HttpService,
        { get: () => 'https://test.invalid/api' } as unknown as ConfigService,
        context,
        { isOpen: async () => cycleOpen },
        { read: async () => snapshot },
        registry,
        undefined,
        undefined,
        chain as never,
      );
    });
    beforeEach(async () => {
      gatewayDreps = new Set(['drepA', 'raw']);
      gatewayDown = false;
      rows = [];
      cycleOpen = true;
      pollOpen = true;
      drep = 'drepA';
      bindingStake = 'stakeA';
      bindingDrep = 'drepA';
      snapshot = null;
      vi.clearAllMocks();
      await db.query(
        "TRUNCATE budget_poll_registry_response,budget_poll_registry,budget_response_weight,dreps; INSERT INTO dreps(drep_id,hex,voting_power_ada) VALUES ('drepA','raw','0.000001'); INSERT INTO budget_poll_registry VALUES('1','2','fixture',true,true)",
      );
    });
    afterAll(async () => {
      await db?.destroy();
      if (admin) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.destroy();
      }
    });
    it('weights a vote with the gateway DRep power, never the synced dreps table', async () => {
      await create();
      expect(chain.getDRepInfo).toHaveBeenCalledWith('drepA');
      expect(http.post.mock.calls[0][1].data.drep_voting_power).toBe(
        '12.500001',
      );
    });
    it('refuses a vote when the gateway cannot read the DRep power, recording nothing', async () => {
      gatewayDown = true;
      await expect(create()).rejects.toMatchObject({ status: 503 });
      expect(http.post).not.toHaveBeenCalled();
      expect(await db.query('SELECT * FROM budget_response_weight')).toEqual(
        [],
      );
    });
    const create = () =>
      service.createVote(
        '1',
        { data: { bd_poll_id: '2', vote_result: true } },
        session,
      );
    it('uses the server identity and local ADA power, never upstream stored power', async () => {
      await create();
      expect(http.post.mock.calls[0][1].data).toEqual({
        bd_poll_id: '2',
        vote_result: true,
        drep_id: 'drepA',
        drep_voting_power: '12.500001',
      });
      rows[0].attributes.drep_voting_power = '999999999';
      const tally = await service.tally('1');
      expect(tally.yes).toEqual({
        count: 1,
        powerAda: '12.500001',
        unknownPowerCount: 0,
        sharePercent: '100.0000',
      });
    });
    it('lets a signed-in holder comment without a DRep id and refuses their poll response', async () => {
      drep = null;
      bindingDrep = null;
      await service.createComment(
        '1',
        {
          data: {
            comment_text:
              ' # h\n<script>x</script>![x](https://other.invalid/i)',
          },
        },
        session,
      );
      expect(http.post.mock.calls[0][1].data).not.toHaveProperty('drep_id');
      http.post.mockClear();
      await expect(create()).rejects.toMatchObject({ status: 403 });
      expect(http.post).not.toHaveBeenCalled();
    });
    it('rejects binding mismatches and rechecks ownership between requests before calling GovTool', async () => {
      for (const field of ['stake', 'drep', 'owner']) {
        bindingStake = 'stakeA';
        bindingDrep = 'drepA';
        drep = 'drepA';
        if (field === 'stake') bindingStake = 'stakeB';
        if (field === 'drep') bindingDrep = 'drepB';
        if (field === 'owner') drep = null;
        await expect(create()).rejects.toMatchObject({ status: 403 });
        expect(http.get).not.toHaveBeenCalled();
        expect(http.post).not.toHaveBeenCalled();
      }
    });
    it('rejects missing trusted context instead of reading browser-writable OAuth rows', async () => {
      const unavailable = new BudgetInteractionService(
        db,
        http as unknown as HttpService,
        { get: () => 'https://test.invalid/api' } as unknown as ConfigService,
      );
      await expect(
        unavailable.createComment(
          '1',
          { data: { comment_text: 'text' } },
          session,
        ),
      ).rejects.toMatchObject({ status: 403 });
      expect(http.get).not.toHaveBeenCalled();
      expect(http.post).not.toHaveBeenCalled();
      expect((await unavailable.eligibility('1', session)).reason).toBe(
        'unavailable',
      );
    });
    it('checks closed cycles, closed polls and poll/proposal mismatches before mutation', async () => {
      cycleOpen = false;
      await expect(create()).rejects.toMatchObject({ status: 403 });
      expect(http.get).not.toHaveBeenCalled();
      cycleOpen = true;
      pollOpen = false;
      await expect(create()).rejects.toMatchObject({ status: 403 });
      pollOpen = true;
      await expect(
        service.createVote(
          '3',
          { data: { bd_poll_id: '2', vote_result: true } },
          session,
        ),
      ).rejects.toMatchObject({ status: 400 });
      expect(http.post).not.toHaveBeenCalled();
    });
    it('changes and withdraws only an owned response, removes the receipt and permits a fresh response', async () => {
      await create();
      await service.changeVote('1', { data: { vote_result: false } }, session);
      let t = await service.tally('1');
      expect(t.yes.count).toBe(0);
      expect(t.no.powerAda).toBe('12.500001');
      await service.withdrawVote('1', session);
      expect(await db.query('SELECT * FROM budget_response_weight')).toEqual(
        [],
      );
      t = await service.tally('1');
      expect(t.no.count).toBe(0);
      expect((await service.eligibility('1', session)).canRespond).toBe(true);
      await create();
      expect(rows).toHaveLength(1);
    });
    it('cannot change or withdraw another DRep response', async () => {
      rows = [
        {
          id: '77',
          attributes: { bd_poll_id: '2', drep_id: 'drepB', vote_result: true },
        },
      ];
      await expect(
        service.changeVote('1', { data: { vote_result: false } }, session),
      ).rejects.toMatchObject({ status: 403 });
      await expect(service.withdrawVote('1', session)).rejects.toMatchObject({
        status: 403,
      });
      expect(http.put).not.toHaveBeenCalled();
      expect(http.delete).not.toHaveBeenCalled();
    });
    it('reports signed-out, holder, new DRep, existing response and closed-poll eligibility', async () => {
      expect((await service.eligibility('1')).reason).toBe('signed_out');
      drep = null;
      bindingDrep = null;
      expect(await service.eligibility('1', session)).toMatchObject({
        canComment: true,
        canRespond: false,
        reason: 'not_a_drep',
      });
      drep = 'drepA';
      bindingDrep = 'drepA';
      expect((await service.eligibility('1', session)).canRespond).toBe(true);
      await create();
      expect(await service.eligibility('1', session)).toMatchObject({
        reason: 'already_responded',
        canChange: true,
        canWithdraw: true,
      });
      pollOpen = false;
      expect(await service.eligibility('1', session)).toMatchObject({
        reason: 'poll_closed',
        canChange: false,
        canWithdraw: false,
      });
    });
    it('asks an expired GovTool sign-in to sign in again instead of refusing eligibility', async () => {
      govToolTtl = -1000;
      try {
        expect(await service.eligibility('1', session)).toMatchObject({
          reason: 'govtool_sign_in_needed',
          canComment: false,
          canRespond: false,
        });
        await expect(create()).rejects.toMatchObject({ status: 403 });
      } finally {
        govToolTtl = 60000;
      }
    });
    it('pages all 1,001 responses, ignores upstream powers and explicitly counts unknown power', async () => {
      rows = Array.from({ length: 1001 }, (_, i) => ({
        id: String(i + 1),
        attributes: {
          bd_poll_id: '2',
          drep_id: `drep${i}`,
          vote_result: true,
          drep_voting_power: '999',
        },
      }));
      const t = await service.tally('1');
      expect(t.yes).toEqual({
        count: 1001,
        powerAda: '0.000000',
        unknownPowerCount: 1001,
        sharePercent: null,
      });
      expect(http.get).toHaveBeenCalledTimes(12);
    });
    it('uses the same complete set for more than 1,000 responders on each side', async () => {
      rows = Array.from({ length: 2002 }, (_, i) => ({
        id: String(i + 1),
        attributes: {
          bd_poll_id: '2',
          drep_id: `external${i}`,
          vote_result: i < 1001,
        },
      }));
      const result = await service.tally('1');
      expect(result.yes.count).toBe(1001);
      expect(result.no.count).toBe(1001);
      expect(result.yes.unknownPowerCount).toBe(1001);
      expect(result.no.unknownPowerCount).toBe(1001);
      expect(result.responders).toHaveLength(2002);
      expect(http.get).toHaveBeenCalledTimes(22);
    });
    it('excludes returned withdrawn records and rejects incomplete pages', async () => {
      rows = [
        {
          id: '1',
          attributes: {
            bd_poll_id: '2',
            drep_id: 'A',
            vote_result: true,
            withdrawn: true,
          },
        },
      ];
      const withdrawn = await service.tally('1');
      expect(withdrawn.yes.count).toBe(0);
      expect(withdrawn.responders).toEqual([
        expect.objectContaining({
          id: '1',
          withdrawn: true,
          powerAda: null,
          sharePercent: null,
        }),
      ]);
      http.get.mockImplementationOnce(() =>
        of({
          data: page([
            {
              id: '2',
              attributes: { bd_proposal_id: '1', is_poll_active: true },
            },
          ]),
        }),
      );
      http.get.mockImplementationOnce(() =>
        of({ data: page([], 1, 1001, 11) }),
      );
      await expect(service.tally('1')).rejects.toMatchObject({ status: 502 });
    });
    it('never returns live weights for a closed cycle, and uses an immutable snapshot when supplied', async () => {
      await create();
      cycleOpen = false;
      const pending = await service.tally('1');
      expect(pending).toMatchObject({
        state: 'pending',
        yes: { count: 1, powerAda: null, sharePercent: null },
      });
      snapshot = {
        ...pending,
        state: 'final',
        snapshot: 'epoch-100',
        yes: {
          count: 1,
          powerAda: '5.000000',
          unknownPowerCount: 0,
          sharePercent: '100.0000',
        },
      };
      expect(await service.tally('1')).toEqual(snapshot);
    });
    it.each([400, 401, 403])(
      'preserves %s without exposing or logging token/body',
      async (status) => {
        http.post.mockImplementationOnce(() =>
          throwError(() => ({
            response: { status, data: 'test-token-not-a-credential' },
            config: {
              headers: { Authorization: 'test-token-not-a-credential' },
            },
          })),
        );
        const log = vi.spyOn(console, 'error');
        try {
          await expect(create()).rejects.toMatchObject({ status });
          expect(log).not.toHaveBeenCalled();
        } finally {
          log.mockRestore();
        }
      },
    );
    it('serializes competing writes across service instances', async () => {
      const second = new BudgetInteractionService(
        db,
        http as unknown as HttpService,
        { get: () => 'https://test.invalid/api' } as unknown as ConfigService,
        context,
        { isOpen: async () => cycleOpen },
        undefined,
        registry,
      );
      const outcomes = await Promise.allSettled([
        create(),
        second.createVote(
          '1',
          { data: { bd_poll_id: '2', vote_result: true } },
          session,
        ),
      ]);
      expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
      expect(rows).toHaveLength(1);
    });
    it('removes a stale local receipt when the upstream response was deleted elsewhere', async () => {
      await create();
      rows = [];
      await db.query(
        "UPDATE budget_response_weight SET recorded_at=clock_timestamp()-interval '1 second'",
      );
      await service.tally('1');
      expect(await db.query('SELECT * FROM budget_response_weight')).toEqual(
        [],
      );
    });
    it('matches a raw GovTool credential to its owned bech32 DRep and keeps the local figure', async () => {
      const raw = '11'.repeat(28);
      drep = bech32.encode('drep', bech32.toWords(Buffer.from(raw, 'hex')));
      bindingDrep = raw;
      gatewayDreps = new Set([drep, raw]);
      await create();
      rows[0].attributes.drep_id = raw;
      expect((await service.tally('1')).yes.powerAda).toBe('12.500001');
    });
    it('refuses the next request after ownership is lost', async () => {
      await create();
      vi.clearAllMocks();
      drep = null;
      await expect(create()).rejects.toMatchObject({ status: 403 });
      expect(http.get).not.toHaveBeenCalled();
      expect(http.post).not.toHaveBeenCalled();
    });
    it('enforces the same closed-poll comment decision as eligibility', async () => {
      pollOpen = false;
      expect((await service.eligibility('1', session)).canComment).toBe(false);
      await expect(
        service.createComment('1', { data: { comment_text: 'text' } }, session),
      ).rejects.toMatchObject({ status: 403 });
      expect(http.post).not.toHaveBeenCalled();
    });
    it('rolls the migration down and up', async () => {
      const r = db.createQueryRunner();
      await r.connect();
      try {
        const m = new BudgetResponseWeights1796156001000();
        await m.down(r);
        await m.up(r);
      } finally {
        await r.release();
      }
    });
  },
);
