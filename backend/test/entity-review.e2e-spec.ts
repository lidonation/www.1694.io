import { EntityMessages1796424300000 } from '../src/migrations/1796424300000-EntityMessages';
import { EntityClaims1796422000000 } from '../src/migrations/1796422000000-EntityClaims';
import { EntityDisputes1796422000000 } from '../src/migrations/1796422000000-EntityDisputes';
import catalogue from '../src/entity-registry/data/public-record-2026-11-19.json';
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { type INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import request from 'supertest';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { bech32 } from 'bech32';
import { EntityReviewModule } from '../src/entity-review/entity-review.module';
import { EntityReviewService } from '../src/entity-review/entity-review.service';
import { EntityReviewerPolicy } from '../src/auth/entity-reviewer.policy';
import { JwtStrategy } from '../src/auth/strategies/jwt.strategy';
import {
  configureSessionSecurity,
  SESSION_COOKIE,
} from '../src/auth/session-cookie';
import { EntityRegistry1796400000000 } from '../src/migrations/1796400000000-EntityRegistry';
import { EntityReviewAudit1796421000000 } from '../src/migrations/1796421000000-EntityReviewAudit';
import { EntityRecordTemplates1796424200000 } from '../src/migrations/1796424200000-EntityRecordTemplates';
import { EntityWalletLinks1796424000000 } from '../src/migrations/1796424000000-EntityWalletLinks';
import { ENTITY_RECORD_SQL } from '../src/entity-registry/entity-profile.sql';
import { publicEntityChanges } from '../src/entity-registry/entity-profile.contract';
import { canonicalActionId } from '../src/proposals/proposal-votes.service';

const databaseUrl =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const stake = (n: number, network = 0) =>
  bech32.encode(
    network ? 'stake' : 'stake_test',
    bech32.toWords(
      Uint8Array.from([0xe0 | network, ...new Array<number>(28).fill(n)]),
    ),
  );
const reviewer = stake(1),
  other = stake(2),
  manager = stake(3);
const id = 'ent_intersect';
const base = `/entity-review/entities/${id}/ties`;
const tie = {
  kind: 'action' as const,
  actionRef: `${'a'.repeat(64)}#0`,
  basis: 'Checked announcement',
};
const proposal = {
  kind: 'proposal' as const,
  proposalSource: 'group/test/cycle/one',
  proposalId: 'p1',
  basis: 'Checked proposal',
};

describe.skipIf(!databaseUrl)(
  'entity review: HTTP sessions and PostgreSQL decisions',
  () => {
    let db: DataSource, admin: DataSource, app: INestApplication;
    const schema = `review_${randomUUID().replaceAll('-', '')}`;
    const config: Record<string, string> = {
      CARDANO_NETWORK: 'preview',
      JWT_SECRET: 'entity-review-test-only',
    };
    const lists = {
      mainnet: [] as string[],
      preview: [reviewer],
      preprod: [] as string[],
    };
    const signatures = new Map(
      [reviewer, other, manager].map((stakeKey, i) => [
        i + 1,
        { id: i + 1, stakeKey },
      ]),
    );
    const jwt = new JwtService({ secret: config.JWT_SECRET });
    const cookie = (stakeKey: string, id = 1, expiresIn = '1h') =>
      `${SESSION_COOKIE}=${jwt.sign({ sub: id, stakeKey, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: expiresIn as '1h' })}`;
    const http = () =>
      request
        .agent(app.getHttpServer() as Server)
        .set('Origin', 'https://preview.1694.io');
    const origin = 'https://preview.1694.io';
    const counts = async () => ({
      ties: await db.query<unknown[]>(
        'SELECT * FROM entity_governance_actions WHERE action_ref=$1',
        [tie.actionRef],
      ),
      records: await db.query<unknown[]>(
        "SELECT * FROM entity_records WHERE author='Lido Nation'",
      ),
      audit: await db.query<unknown[]>('SELECT * FROM entity_review_audit'),
    });
    beforeAll(async () => {
      admin = await new DataSource({
        type: 'postgres',
        url: databaseUrl,
      }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url: databaseUrl,
        extra: { options: `-c search_path=${schema}` },
      }).initialize();
      await db.transaction(async (m) => {
        await m.query(`CREATE TABLE proposals(id text,tx_hash text,cert_index integer);
          CREATE TABLE proposal_metadata(proposal_id text,json_metadata jsonb,error jsonb,anchor_check text);`);
        await m.query('INSERT INTO proposals VALUES ($1,$2,0)', [
          'action',
          tie.actionRef.split('#')[0],
        ]);
        await m.query(
          'INSERT INTO proposal_metadata(proposal_id,json_metadata) VALUES ($1,$2::jsonb)',
          ['action', JSON.stringify({ body: { title: 'Snapshot title' } })],
        );
        await m.query('CREATE TABLE funding_groups(slug text PRIMARY KEY)');
        for (const slug of new Set(
          catalogue.entities.flatMap((e) => e.groups),
        )) {
          await m.query('INSERT INTO funding_groups VALUES($1)', [slug]);
        }
        await new EntityRegistry1796400000000().up(m as never);
        await new EntityReviewAudit1796421000000().up(m as never);
        await new EntityWalletLinks1796424000000().up(m as never);
        await new EntityRecordTemplates1796424200000().up(m as never);
        await new EntityClaims1796422000000().up(m as never);
        await new EntityDisputes1796422000000().up(m as never);
        await new EntityMessages1796424300000().up(m as never);
        await m.query(
          'UPDATE entities SET approved_claim_count=1 WHERE id=$1',
          [id],
        );
      });
      const source = Object.create(db) as DataSource;
      source.getRepository = (() => ({
        findOne: vi.fn(
          ({ where }: { where: { id: number; stakeKey: string } }) => {
            const s = signatures.get(where.id);
            return s?.stakeKey === where.stakeKey ? s : null;
          },
        ),
      })) as never;
      const module = await Test.createTestingModule({
        imports: [EntityReviewModule],
        providers: [JwtStrategy, ConfigService],
      })
        .overrideProvider(EntityReviewerPolicy)
        .useValue(
          new EntityReviewerPolicy(
            { get: (key: string) => config[key] } as ConfigService,
            lists,
          ),
        )
        .overrideProvider(ConfigService)
        .useValue({ get: (key: string) => config[key] })
        .useMocker((token) =>
          token === getDataSourceToken() ? source : undefined,
        )
        .compile();
      app = module.createNestApplication({ logger: false });
      configureSessionSecurity(app, origin);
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
    it('conceals every route from visitors, ordinary accounts, managers and invalid sessions, even malformed input', async () => {
      for (const session of [
        undefined,
        cookie(other, 2),
        cookie(manager, 3),
        cookie(reviewer, 1, '-1s'),
        cookie(reviewer, 99),
        'bad-cookie',
      ]) {
        for (const method of ['get', 'post', 'delete'] as const) {
          const call = http()[method](base);
          if (session) call.set('Cookie', session);
          if (method !== 'get')
            call.send({ nonsense: 'not validated before authorization' });
          const denied = await call
            .expect(404)
            .expect('Cache-Control', 'no-store');
          // Same body Nest sends for a route that does not exist.
          expect(denied.body).toEqual({
            message: `Cannot ${method.toUpperCase()} ${base}`,
            error: 'Not Found',
            statusCode: 404,
          });
        }
      }
      const unrouted = await http().get(`${base}/absent`).expect(404);
      expect(unrouted.body).toEqual({
        message: `Cannot GET ${base}/absent`,
        error: 'Not Found',
        statusCode: 404,
      });
    });
    it('checks the live list, canonical spelling and network on each request without changing the JWT', async () => {
      const session = cookie(reviewer);
      await http().get(base).set('Cookie', session).expect(200);
      // The strategy has validated this session; canonical matching is independent of spelling.
      signatures.set(1, { id: 1, stakeKey: reviewer.toUpperCase() });
      await http()
        .get(base)
        .set('Cookie', cookie(reviewer.toUpperCase()))
        .expect(200);
      signatures.set(1, { id: 1, stakeKey: reviewer });
      lists.preview = [];
      await http().get(base).set('Cookie', session).expect(404);
      lists.preview = [reviewer];
      config.CARDANO_NETWORK = 'preprod';
      await http().get(base).set('Cookie', session).expect(404);
      config.CARDANO_NETWORK = 'unknown';
      await http().get(base).set('Cookie', session).expect(404);
      config.CARDANO_NETWORK = 'preview';
    });
    it('requires a nonblank basis for both decisions', async () => {
      for (const method of ['post', 'delete'] as const) {
        for (const body of [
          { ...tie, basis: '' },
          { ...tie, basis: ' ' },
        ]) {
          await http()
            [method](base)
            .set('Cookie', cookie(reviewer))
            .send(body)
            .expect(400);
        }
      }
    });
    it('adds, lists and removes both tie kinds, recording only fixed public labels and private reviewer details', async () => {
      for (const input of [tie, proposal]) {
        const body = { ...input, reviewer: other, network: 'mainnet' };
        await http()
          .post(base)
          .set('Cookie', cookie(reviewer))
          .send(body)
          .expect(200);
        await http()
          .post(base)
          .set('Cookie', cookie(reviewer))
          .send(input)
          .expect(409);
        const list = await http()
          .get(base)
          .set('Cookie', cookie(reviewer))
          .expect(200);
        expect((list.body as { data: unknown[] }).data).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ kind: input.kind, basis: 'lido_nation' }),
          ]),
        );
        await http()
          .delete(base)
          .set('Cookie', cookie(reviewer))
          .send({ ...input, basis: 'Superseded evidence' })
          .expect(200);
        await http()
          .delete(base)
          .set('Cookie', cookie(reviewer))
          .send(input)
          .expect(404);
      }
      const audit = await db.query<
        Array<{
          reviewer_stake_address: string;
          reason: string;
          network: string;
          details: unknown;
        }>
      >('SELECT * FROM entity_review_audit ORDER BY id');
      expect(audit).toHaveLength(4);
      expect(audit[0]).toMatchObject({
        reviewer_stake_address: reviewer,
        reason: tie.basis,
        network: 'preview',
      });
      // The reason is kept once, in its own column; details carry only the target.
      expect(audit.map((row) => row.details)).toEqual([
        { kind: 'action', actionRef: tie.actionRef },
        { kind: 'action', actionRef: tie.actionRef },
        {
          kind: 'proposal',
          proposalSource: proposal.proposalSource,
          proposalId: proposal.proposalId,
        },
        {
          kind: 'proposal',
          proposalSource: proposal.proposalSource,
          proposalId: proposal.proposalId,
        },
      ]);
      expect(audit[1].reason).toBe('Superseded evidence');
      await db.query(
        `UPDATE proposal_metadata SET json_metadata='{"body":{"title":"Edited title"}}'`,
      );
      const [record] = await db.query<
        Array<{ data: Array<{ author: string }> }>
      >(ENTITY_RECORD_SQL, [id, [...publicEntityChanges], 100, 0]);
      expect(
        record.data.filter(
          (r: { author: string }) => r.author === 'Lido Nation',
        ),
      ).toHaveLength(4);
      expect(record.data).toContainEqual(
        expect.objectContaining({
          key: 'action_tied',
          params: { title: 'Snapshot title' },
          author: 'Lido Nation',
        }),
      );
      expect(JSON.stringify(record)).not.toContain('Edited title');
      expect(JSON.stringify(record)).not.toContain(reviewer);
      expect(JSON.stringify(record)).not.toContain(tie.basis);
      await expect(
        db.query("UPDATE entity_review_audit SET reason='redacted'"),
      ).rejects.toThrow('append-only');
      const missing = `/entity-review/entities/ent_missing/ties`;
      await http().get(missing).set('Cookie', cookie(reviewer)).expect(404);
      await http()
        .post(missing)
        .set('Cookie', cookie(reviewer))
        .send(tie)
        .expect(404);
    });
    it('rolls back the tie and Record when the final audit write fails', async () => {
      const before = await counts();
      await db.query(`CREATE FUNCTION refuse_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced audit failure'; END $$;
      CREATE TRIGGER refuse_audit BEFORE INSERT ON entity_review_audit FOR EACH ROW EXECUTE FUNCTION refuse_audit()`);
      try {
        await expect(
          app
            .get(EntityReviewService)
            .add(id, tie, { stakeKey: reviewer, network: 'preview' }),
        ).rejects.toThrow('forced audit failure');
      } finally {
        await db.query(
          'DROP TRIGGER refuse_audit ON entity_review_audit; DROP FUNCTION refuse_audit()',
        );
      }
      expect(await counts()).toEqual(before);
    });
    it('serializes competing decisions and isolates network-scoped removal', async () => {
      const responses = await Promise.all(
        [1, 2].map(() =>
          http().post(base).set('Cookie', cookie(reviewer)).send(tie),
        ),
      );
      expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
      await db.query(
        `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence) VALUES($1,'preprod',$2,'public_record',CURRENT_DATE,'fixture')`,
        [id, tie.actionRef],
      );
      await http()
        .delete(base)
        .set('Cookie', cookie(reviewer))
        .send(tie)
        .expect(200);
      expect(
        await db.query(
          "SELECT * FROM entity_governance_actions WHERE network='preprod' AND action_ref=$1",
          [tie.actionRef],
        ),
      ).toHaveLength(1);
    });
    it('snapshots the trimmed title, or the canonical action id when no readable title is indexed', async () => {
      const padded = `${'c'.repeat(64)}#0`;
      const unindexed = `${'d'.repeat(64)}#1`;
      await db.query("INSERT INTO proposals VALUES ('padded',$1,0)", [
        padded.split('#')[0],
      ]);
      await db.query(
        `INSERT INTO proposal_metadata(proposal_id,json_metadata) VALUES ('padded','{"body":{"title":"  Padded title  "}}')`,
      );
      for (const actionRef of [padded, unindexed])
        await http()
          .post(base)
          .set('Cookie', cookie(reviewer))
          .send({ ...tie, actionRef })
          .expect(200);
      const [record] = await db.query<
        Array<{ data: Array<{ key?: string; params?: unknown }> }>
      >(ENTITY_RECORD_SQL, [id, [...publicEntityChanges], 2, 0]);
      expect(record.data.map((r) => [r.key, r.params])).toEqual([
        ['action_tied', { title: canonicalActionId(unindexed) }],
        ['action_tied', { title: 'Padded title' }],
      ]);
    });
    it('refuses to roll back the template schema after snapshots have been recorded', async () => {
      const runner = db.createQueryRunner();
      try {
        await expect(
          new EntityRecordTemplates1796424200000().down(runner),
        ).rejects.toThrow('roll forward to preserve history');
      } finally {
        await runner.release();
      }
    });
    it('migration down removes only private review storage and up recreates it', async () => {
      const records = await db.query<unknown[]>(
        'SELECT * FROM entity_records ORDER BY id',
      );
      await new EntityReviewAudit1796421000000().down(db.createQueryRunner());
      expect(
        await db.query<unknown[]>('SELECT * FROM entity_records ORDER BY id'),
      ).toEqual(records);
      await new EntityReviewAudit1796421000000().up(db.createQueryRunner());
    });
  },
);
