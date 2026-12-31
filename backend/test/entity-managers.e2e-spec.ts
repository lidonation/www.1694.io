import { EntityWorkRequests1798610400000 } from '../src/migrations/1798610400000-EntityWorkRequests';
import { EntityAwardsModule } from '../src/entity-registry/entity-awards.module';
import { fakeEntityAwardsModule } from './entity-awards.fake';
import { EntityDRepLinks1798200838000 } from '../src/migrations/1798200838000-EntityDRepLinks';
import { RuntimeConfigService } from '../src/runtime-config/runtime-config.service';
import { EntityActionTies1796424700000 } from '../src/migrations/1796424700000-EntityActionTies';
import 'reflect-metadata';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import type { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import request from 'supertest';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { bech32 } from 'bech32';
import { EntityClaimsModule } from '../src/entity-claims/entity-claims.module';
import { EntityDetailsModule } from '../src/entity-details/entity-details.module';
import { EntityReviewModule } from '../src/entity-review/entity-review.module';
import { ClaimMailService } from '../src/entity-claims/claim-mail.service';
import { PrivateUploadStore } from '../src/attachment/private-upload.store';
import { GatewayActionsModule } from '../src/governance/gateway-actions.module';
import {
  chainAction,
  fakeGateway,
  fakeGatewayModule,
} from './gateway-actions.fake';
import { EntityReviewerPolicy } from '../src/auth/entity-reviewer.policy';
import { JwtStrategy } from '../src/auth/strategies/jwt.strategy';
import {
  configureSessionSecurity,
  SESSION_COOKIE,
} from '../src/auth/session-cookie';
import { ENTITY_RECORD_SQL } from '../src/entity-registry/entity-profile.sql';
import { publicEntityChanges } from '../src/entity-registry/entity-profile.contract';
import { readPublicLinks } from '../src/entity-wallet-links/entity-wallet-links.public';
import type {
  ReviewEntitiesPage,
  ReviewEntityDetail,
} from '../src/entity-review/entity-lookup.contract';
import { FundingGroups1796175000000 } from '../src/migrations/1796175000000-FundingGroups';
import { AddTreasuryHistory1796218000000 } from '../src/migrations/1796218000000-AddTreasuryHistory';
import { EntityRegistry1796400000000 } from '../src/migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../src/migrations/1796425500000-EntityMerges';
import { DonationDonorNames1796420000000 } from '../src/migrations/1796420000000-DonationDonorNames';
import { EntityReviewAudit1796421000000 } from '../src/migrations/1796421000000-EntityReviewAudit';
import { EntityClaims1796422000000 } from '../src/migrations/1796422000000-EntityClaims';
import { EntityDisputes1796422000000 } from '../src/migrations/1796422000000-EntityDisputes';
import { EntityDetails1796423000000 } from '../src/migrations/1796423000000-EntityDetails';
import { EntityWalletLinks1796424000000 } from '../src/migrations/1796424000000-EntityWalletLinks';
import { EntityRecordTemplates1796424200000 } from '../src/migrations/1796424200000-EntityRecordTemplates';
import { EntityMessages1796424300000 } from '../src/migrations/1796424300000-EntityMessages';
import { EntityReviewQueues1796424400000 } from '../src/migrations/1796424400000-EntityReviewQueues';
import { EntityClaimEnded1796424600000 } from '../src/migrations/1796424600000-EntityClaimEnded';

const databaseUrl =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const stake = (n: number) =>
  bech32.encode(
    'stake_test',
    bech32.toWords(Uint8Array.from([0xe0, ...new Array<number>(28).fill(n)])),
  );
const [reviewer, ama, ben, stranger, cleo] = [1, 2, 3, 4, 5].map(stake);
const accounts = [reviewer, ama, ben, stranger, cleo];
const origin = 'https://preview.1694.io';
const kijani = 'ent_kijani_labs';
const ref = (n: number) => `${String(n).repeat(64).slice(0, 64)}#0`;
const gateway = fakeGateway([chainAction(ref(1))], {
  [ref(1)]: { body: { title: 'Fund the Kijani node' } },
});

describe.skipIf(!databaseUrl)(
  'ending a manager, and the Entities look-up',
  () => {
    let db: DataSource, admin: DataSource, app: INestApplication;
    const schema = `managers_${randomUUID().replaceAll('-', '')}`;
    const config = new ConfigService({
      CARDANO_NETWORK: 'preview',
      JWT_SECRET: 'managers-test-only',
    });
    const jwt = new JwtService({ secret: 'managers-test-only' });
    const cookie = (stakeKey: string) =>
      `${SESSION_COOKIE}=${jwt.sign({ sub: accounts.indexOf(stakeKey) + 1, stakeKey, loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: '1h' })}`;
    const http = () => request(app.getHttpServer() as Server);
    const get = (path: string, stakeKey?: string) =>
      stakeKey
        ? http().get(path).set('Cookie', cookie(stakeKey))
        : http().get(path);
    const post = (path: string, stakeKey: string) =>
      http().post(path).set('Origin', origin).set('Cookie', cookie(stakeKey));
    const remove = (
      claimId: string,
      body: object = { reason: 'Left the company in May.' },
      by = reviewer,
    ) =>
      post(
        `/entity-review/entities/${kijani}/managers/${claimId}/remove`,
        by,
      ).send(body);
    const leave = (stakeKey: string, slug = 'kijani-labs') =>
      post(`/entities/${slug}/managers/me/leave`, stakeKey);
    const me = async (stakeKey?: string) =>
      (await get('/entities/kijani-labs/me', stakeKey).expect(200))
        .body as Record<string, unknown>;

    /** An approved claim, approved `days` ago, as a reviewer's approval leaves it. */
    const manager = async (
      stakeKey: string,
      name: string,
      days: number,
      locale = 'en',
    ) => {
      const id = randomUUID();
      await db.query(
        `INSERT INTO entity_claims(id,entity_id,stake_key,code,name,role,email,published_code_url,authorised,state,submitted_at,email_confirmed_at,review_started_at,decided_at,message_locale)
       VALUES($1,$2,$3,$4,$5,'Director',$6,'https://kijani.example/code',true,'approved',
         now()-make_interval(days=>$7+2),now()-make_interval(days=>$7+2),now()-make_interval(days=>$7+1),now()-make_interval(days=>$7),$8)`,
        [
          id,
          kijani,
          stakeKey,
          randomUUID(),
          name,
          `${name.split(' ')[0].toLowerCase()}@kijani.example`,
          days,
          locale,
        ],
      );
      await db.query(
        'UPDATE entities SET approved_claim_count=approved_claim_count+1 WHERE id=$1',
        [kijani],
      );
      return id;
    };
    const waitingClaim = (stakeKey: string, confirmed = true) =>
      db.query(
        `INSERT INTO entity_claims(id,entity_id,stake_key,code,name,role,email,published_code_url,authorised,state,email_confirmed_at,token_hash,token_expires_at)
       VALUES($1,$2,$3,$4,'Waiting Person','Engineer','wait@kijani.example','https://kijani.example/code',true,'submitted',
         ${confirmed ? 'now()' : 'NULL'},${confirmed ? 'NULL' : "'hash'"},${confirmed ? 'NULL' : "now()+interval '1 day'"})`,
        [randomUUID(), kijani, stakeKey, randomUUID()],
      );
    const link = async (n: number, state = 'linked') => {
      const attempt = randomUUID();
      await db.query(
        `INSERT INTO entity_wallet_link_attempts(id,entity_id,network,action_ref,stake_address,issued_to,issued_at,expires_at,state,decided_at)
       VALUES($1,$2,'preview',$3,$4,'session',now()-interval '2 days',now()-interval '1 day','proved',now()-interval '2 days')`,
        [attempt, kijani, ref(n), stake(40 + n)],
      );
      const id = randomUUID();
      const ended = state !== 'linked';
      await db.query(
        `INSERT INTO entity_wallet_links(id,entity_id,network,action_ref,stake_address,address_kind,state,method,proved_at,attempt_id,ended_at,ended_by,reason)
       VALUES($1,$2,'preview',$3,$4,'key',$5,'signed_message',now()-interval '2 days',$6,$7,$8,$9)`,
        [
          id,
          kijani,
          ref(n),
          stake(40 + n),
          state,
          attempt,
          ended ? new Date() : null,
          state === 'revoked' ? 'Lido Nation' : ended ? 'The entity' : null,
          ended
            ? state === 'revoked'
              ? 'Key compromised.'
              : 'Rotated keys.'
            : null,
        ],
      );
      if (!ended)
        await db.query(
          'UPDATE entities SET active_wallet_link_count=active_wallet_link_count+1 WHERE id=$1',
          [kijani],
        );
      return id;
    };
    const donorName = async () => {
      const reference = randomUUID();
      await db.query(
        `INSERT INTO treasury_movements VALUES('preview',1,'donation',$1,5,$2,now(),$3::jsonb)`,
        [
          reference,
          'a'.repeat(64),
          JSON.stringify([{ address: 'addr_test', stake_address: stake(60) }]),
        ],
      );
      await db.query(
        `INSERT INTO donation_donor_names(network,epoch,reference,stake_address,entity_id,method,proved_at,challenge_id)
       VALUES('preview',1,$1,$2,$3,'signed_message','2024-01-01','proof')`,
        [reference, stake(60), kijani],
      );
    };
    const liveDonorNames = async () =>
      (
        await db.query<{ n: number }[]>(
          'SELECT count(*)::int AS n FROM donation_donor_names WHERE entity_id=$1 AND removed_at IS NULL',
          [kijani],
        )
      )[0].n;
    /** The Record and the review audit are append-only: each test reads only what it wrote. */
    const since = { record: 0, audit: 0 };
    const record = async () =>
      (
        (
          await db.query(ENTITY_RECORD_SQL, [
            kijani,
            publicEntityChanges,
            100,
            0,
          ])
        )[0].data as Array<Record<string, unknown>>
      ).filter((entry) => Number(entry.id) > since.record);
    const audits = () =>
      db.query<
        {
          reviewer: string;
          decision: string;
          reason: string;
          details: object;
          recorded: boolean;
        }[]
      >(
        `SELECT reviewer_stake_address AS reviewer,decision,reason,details,record_id IS NOT NULL AS recorded
       FROM entity_review_audit WHERE entity_id=$1 AND id>$2 ORDER BY id`,
        [kijani, since.audit],
      );
    const messages = () =>
      db.query<
        {
          template_key: string;
          recipient_reference: string;
          locale: string;
          template_values: Record<string, string>;
        }[]
      >(
        'SELECT template_key,recipient_reference,locale,template_values FROM entity_messages ORDER BY created_at,id',
      );
    const entity = async () =>
      (
        await db.query<{ count: number; status: string }[]>(
          'SELECT approved_claim_count AS count,status FROM entities WHERE id=$1',
          [kijani],
        )
      )[0];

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
      const r = db.createQueryRunner();
      await r.connect();
      try {
        await r.query(`CREATE TABLE drep (id serial PRIMARY KEY,"createdAt" timestamp DEFAULT now(),"updatedAt" timestamp DEFAULT now(),"deletedAt" timestamp);
        CREATE TABLE signature (id serial PRIMARY KEY,"drepId" int REFERENCES drep(id),"voterId" text,drep_bech32 text,"stakeKey" text,signature text,"signatureKey" text,"lastSignedIn" timestamp,type text);`);
        await new FundingGroups1796175000000().up(r);
        await r.startTransaction();
        await new EntityRegistry1796400000000().up(r);
        await new EntityMerges1796425500000().up(r);
        await r.commitTransaction();
        for (const migration of [
          AddTreasuryHistory1796218000000,
          DonationDonorNames1796420000000,
          EntityReviewAudit1796421000000,
          EntityClaims1796422000000,
          EntityDisputes1796422000000,
          EntityDetails1796423000000,
          EntityWalletLinks1796424000000,
          EntityRecordTemplates1796424200000,
          EntityMessages1796424300000,
          EntityReviewQueues1796424400000,
          EntityClaimEnded1796424600000,
          EntityActionTies1796424700000,
          EntityWorkRequests1798610400000,
          EntityDRepLinks1798200838000,
        ])
          await new migration().up(r);
        await r.query(`INSERT INTO treasury_epochs(network,epoch,treasury,reserves,fees,deposits_stake,deposits_drep,deposits_proposal,withdrawals_paid,withdrawals_unpaid,incomplete_reason,read_at)
        VALUES('preview',1,1,1,1,1,1,1,0,0,'missing_opening',now())`);
        await r.startTransaction();
        await r.query(
          `INSERT INTO entities(id,slug,kind) VALUES($1,'kijani-labs','company')`,
          [kijani],
        );
        await r.query(
          `INSERT INTO entity_slugs(slug,entity_id) VALUES('kijani-labs',$1),('kijani',$1)`,
          [kijani],
        );
        await r.query(
          `INSERT INTO entity_details(entity_id,field,value,source,recorded_on,evidence) VALUES
         ($1,'name','"Kijani Labs"','public_record',CURRENT_DATE,'Public site'),
         ($1,'website','"https://kijani.example"','public_record',CURRENT_DATE,'Public site')`,
          [kijani],
        );
        await r.query(
          `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence) VALUES
         ($1,'preview',$2,'action_metadata','2026-11-01','Metadata'),
         ($1,'preview',$3,'lido_nation','2026-11-02','Checked by a person'),
         ($1,'mainnet',$2,'public_record','2026-11-03','Other network')`,
          [kijani, ref(1), ref(2)],
        );
        await r.commitTransaction();
      } finally {
        await r.release();
      }
      const source = Object.create(db) as DataSource;
      source.getRepository = (() => ({
        findOne: ({ where }: { where: { id: number; stakeKey: string } }) =>
          accounts[where.id - 1] === where.stakeKey
            ? { id: where.id, stakeKey: where.stakeKey }
            : null,
      })) as never;
      const module = await Test.createTestingModule({
        imports: [EntityClaimsModule, EntityDetailsModule, EntityReviewModule],
        providers: [JwtStrategy, ConfigService],
      })
        .overrideModule(EntityAwardsModule)
        .useModule(fakeEntityAwardsModule())
        .overrideModule(GatewayActionsModule)
        .useModule(fakeGatewayModule(gateway))
        .overrideProvider(ClaimMailService)
        .useValue({ send: () => Promise.resolve() })
        .overrideProvider(PrivateUploadStore)
        .useValue({})
        .overrideProvider(ConfigService)
        .useValue(config)
        .overrideProvider(EntityReviewerPolicy)
        .useValue(
          new EntityReviewerPolicy(config, {
            mainnet: [],
            preview: [reviewer],
            preprod: [],
          }),
        )
        .useMocker((token) =>
          token === getDataSourceToken()
            ? source
            : token === RuntimeConfigService
              ? { isEnabled: () => true }
              : undefined,
        )
        .compile();
      app = module.createNestApplication({ logger: false });
      configureSessionSecurity(app, origin);
      await app.init();
    }, 60000);
    beforeEach(async () => {
      await db.query(`DELETE FROM entity_messages;
      DELETE FROM entity_claims; DELETE FROM entity_claim_codes; DELETE FROM entity_claim_rate_event;
      DELETE FROM entity_detail_changes;
      DELETE FROM donation_donor_names; DELETE FROM treasury_movements;
      DELETE FROM entity_wallet_links; DELETE FROM entity_wallet_link_attempts;
      UPDATE entities SET approved_claim_count=0, active_wallet_link_count=0;`);
      const [marks] = await db.query<{ record: number; audit: number }[]>(
        `SELECT (SELECT COALESCE(max(id),0) FROM entity_records)::int AS record,
          (SELECT COALESCE(max(id),0) FROM entity_review_audit)::int AS audit`,
      );
      Object.assign(since, marks);
    });
    afterAll(async () => {
      await app?.close();
      await db?.destroy();
      if (admin?.isInitialized) {
        await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        await admin.destroy();
      }
    });

    describe('the ended state', () => {
      it('keeps an ended claim with when and by whom, and a reason only for a removal', async () => {
        const id = await manager(ama, 'Ama Owusu', 10);
        const end = (by: string, reason: string | null) =>
          db.query(
            `UPDATE entity_claims SET state='ended',ended_at=now(),ended_by=$2,end_reason=$3 WHERE id=$1`,
            [id, by, reason],
          );
        await expect(end('Lido Nation', null)).rejects.toThrow(
          /entity_claims_end_reason/,
        );
        await expect(end('Lido Nation', '  ')).rejects.toThrow(
          /entity_claims_end_reason/,
        );
        await expect(end('The entity', 'A reason')).rejects.toThrow(
          /entity_claims_end_reason/,
        );
        await expect(end('Someone', null)).rejects.toThrow(/ended_by/);
        await expect(
          db.query(`UPDATE entity_claims SET state='ended' WHERE id=$1`, [id]),
        ).rejects.toThrow(/entity_claims_ended/);
        await expect(
          db.query(
            `UPDATE entity_claims SET state='ended',ended_at=now(),ended_by='The entity',decided_at=NULL WHERE id=$1`,
            [id],
          ),
        ).rejects.toThrow(/entity_claims_decided/);
        await end('The entity', null);
      });

      it('reverses and reapplies, and refuses to reverse once a claim has ended', async () => {
        const migration = new EntityClaimEnded1796424600000();
        await migration.down(db.createQueryRunner());
        await expect(
          db.query(`UPDATE entity_claims SET state='ended'`),
        ).resolves.toBeDefined();
        await migration.up(db.createQueryRunner());
        const id = await manager(ama, 'Ama Owusu', 10);
        await db.query(
          `UPDATE entity_claims SET state='ended',ended_at=now(),ended_by='The entity' WHERE id=$1`,
          [id],
        );
        await expect(migration.down(db.createQueryRunner())).rejects.toThrow(
          /roll forward/,
        );
        expect(
          (
            await db.query(`SELECT state FROM entity_claims WHERE id=$1`, [id])
          )[0].state,
        ).toBe('ended');
      });

      describe('removing a manager and stopping managing', () => {
        it('removes one of two managers: the Record names nobody, the other is told, access ends at once', async () => {
          const first = await manager(ama, 'Ama Owusu', 30, 'sw');
          const second = await manager(ben, 'Ben Kariuki', 10);
          await get('/entities/kijani-labs/details', ama).expect(200);
          const response = await remove(first)
            .expect(200)
            .expect('Cache-Control', 'no-store');
          expect(response.body).toEqual({
            claimId: first,
            lastManager: false,
            managers: 1,
          });
          expect(await entity()).toEqual({ count: 1, status: 'claimed' });
          await get('/entities/kijani-labs/details', ama).expect(404);
          await get('/entities/kijani-labs/details', ben).expect(200);
          const [entry] = await record();
          expect(entry).toMatchObject({
            key: 'manager_removed',
            params: {},
            author: 'Lido Nation',
          });
          expect(JSON.stringify(await record())).not.toMatch(
            /Ama|Owusu|Left the company|stake_test/,
          );
          const sent = await messages();
          expect(
            sent.map((m) => [m.template_key, m.recipient_reference, m.locale]),
          ).toEqual([
            ['manager_removed', first, 'sw'],
            ['manager_removed_other', second, 'en'],
          ]);
          expect(sent[0].template_values).toEqual({
            entity: 'Kijani Labs',
            date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
            reason: 'Left the company in May.',
          });
          expect(sent[1].template_values).toEqual({
            entity: 'Kijani Labs',
            date: sent[0].template_values.date,
          });
          const [audit] = await audits();
          expect(audit).toEqual({
            reviewer,
            decision: 'manager_removed',
            reason: 'Left the company in May.',
            details: { claimId: first },
            recorded: true,
          });
          expect(
            (
              await db.query(
                'SELECT state,ended_by,end_reason,ended_at IS NOT NULL AS ended,decided_at IS NOT NULL AS decided FROM entity_claims WHERE id=$1',
                [first],
              )
            )[0],
          ).toEqual({
            state: 'ended',
            ended_by: 'Lido Nation',
            end_reason: 'Left the company in May.',
            ended: true,
            decided: true,
          });
          await remove(first).expect(404);
        });

        it('lets one of two managers stop: By The entity, the other is told, and nothing is said to the one who stopped', async () => {
          const first = await manager(ama, 'Ama Owusu', 30);
          const second = await manager(ben, 'Ben Kariuki', 10);
          await leave(ama)
            .expect(200)
            .expect('Cache-Control', 'no-store')
            .expect((r) =>
              expect(r.body).toEqual({
                claimId: first,
                lastManager: false,
                managers: 1,
              }),
            );
          expect(await entity()).toEqual({ count: 1, status: 'claimed' });
          const [entry] = await record();
          expect(entry).toMatchObject({
            key: 'manager_stopped',
            params: {},
            author: 'The entity',
          });
          expect(
            (await messages()).map((m) => [
              m.template_key,
              m.recipient_reference,
            ]),
          ).toEqual([['manager_stopped_other', second]]);
          expect(await audits()).toEqual([]);
          expect(
            (
              await db.query(
                'SELECT ended_by,end_reason FROM entity_claims WHERE id=$1',
                [first],
              )
            )[0],
          ).toEqual({ ended_by: 'The entity', end_reason: null });
          await get('/entities/kijani-labs/details', ama).expect(404);
          await leave(ama).expect(404);
        });

        it('when the only manager stops: Not claimed, links stay public, donor names go, waiting changes are dropped, and anyone may claim', async () => {
          const only = await manager(ama, 'Ama Owusu', 30);
          await link(1);
          await link(2, 'revoked');
          await donorName();
          await waitingClaim(cleo);
          await db.query(
            `INSERT INTO entity_detail_changes(id,entity_id,field,old_value,new_value,submitted_by) VALUES($1,$2,'name','"Kijani Labs"','"Kijani"',$3)`,
            [randomUUID(), kijani, ama],
          );
          const before = await readPublicLinks(db, kijani, 'preview', gateway);
          expect(before).toHaveLength(1);
          await leave(ama)
            .expect(200)
            .expect((r) =>
              expect(r.body).toEqual({
                claimId: only,
                lastManager: true,
                managers: 0,
              }),
            );
          expect(await entity()).toEqual({ count: 0, status: 'unclaimed' });
          expect(await readPublicLinks(db, kijani, 'preview', gateway)).toEqual(
            before,
          );
          expect(await liveDonorNames()).toBe(0);
          const [entry] = await record();
          expect(entry).toMatchObject({
            key: 'last_manager_stopped',
            params: {},
            author: 'The entity',
          });
          expect((await record()).map((e) => e.key)).not.toContain(
            'manager_stopped',
          );
          const sent = await messages();
          expect(
            sent.map((m) => [m.template_key, m.recipient_reference]),
          ).toEqual([['last_manager_stopped', only]]);
          expect(
            await db.query(
              'SELECT state,reason,decided_at IS NOT NULL AS decided FROM entity_detail_changes',
            ),
          ).toEqual([
            {
              state: 'declined',
              reason: 'No one manages this profile now',
              decided: true,
            },
          ]);
          expect(
            await db.query(
              `SELECT state FROM entity_claims WHERE stake_key=$1`,
              [cleo],
            ),
          ).toEqual([{ state: 'submitted' }]);
          expect(await me(stranger)).toEqual({
            state: 'no_claim',
            claimPending: true,
          });
          await post('/entities/kijani-labs/claims/code', stranger).expect(201);
          await post('/entities/kijani-labs/claims/code', ama).expect(201);
        });

        it('when the only manager is removed: By Lido Nation, only they are told, and the profile is not claimed', async () => {
          const only = await manager(ama, 'Ama Owusu', 30);
          await link(1);
          await donorName();
          await remove(only, { reason: 'The organisation closed.' })
            .expect(200)
            .expect((r) =>
              expect(r.body).toEqual({
                claimId: only,
                lastManager: true,
                managers: 0,
              }),
            );
          expect(await entity()).toEqual({ count: 0, status: 'unclaimed' });
          expect(
            await readPublicLinks(db, kijani, 'preview', gateway),
          ).toHaveLength(1);
          expect(await liveDonorNames()).toBe(0);
          const [entry] = await record();
          expect(entry).toMatchObject({
            key: 'last_manager_removed',
            params: {},
            author: 'Lido Nation',
          });
          expect(
            (await messages()).map((m) => [
              m.template_key,
              m.recipient_reference,
            ]),
          ).toEqual([['manager_removed', only]]);
          expect((await audits()).map((a) => a.decision)).toEqual([
            'last_manager_removed',
          ]);
        });

        it('answers 422 without a reason, and 404 to anyone not on the list or not a manager', async () => {
          const first = await manager(ama, 'Ama Owusu', 30);
          for (const body of [{}, { reason: '' }, { reason: '   ' }])
            await remove(first, body).expect(422);
          await remove(first, { reason: 'x', extra: true }).expect(400);
          for (const by of [ama, stranger])
            await remove(first, undefined, by).expect(404);
          await http()
            .post(`/entity-review/entities/${kijani}/managers/${first}/remove`)
            .set('Origin', origin)
            .send({ reason: 'x' })
            .expect(404);
          await remove(randomUUID()).expect(404);
          await post(
            `/entity-review/entities/ent_other/managers/${first}/remove`,
            reviewer,
          )
            .send({ reason: 'x' })
            .expect(404);
          await post(
            `/entity-review/entities/${kijani}/managers/not-a-uuid/remove`,
            reviewer,
          )
            .send({ reason: 'x' })
            .expect(400);
          await leave(stranger).expect(404);
          await leave(reviewer).expect(404);
          await leave(ama, 'no-such-entity').expect(404);
          await http()
            .post('/entities/kijani-labs/managers/me/leave')
            .set('Origin', origin)
            .expect(401);
          expect(await entity()).toEqual({ count: 1, status: 'claimed' });
          expect(await messages()).toEqual([]);
        });

        it('changes nothing when the message cannot be queued', async () => {
          const first = await manager(ama, 'Ama Owusu', 30);
          await manager(ben, 'Ben Kariuki', 10);
          await db.query(
            `CREATE FUNCTION fail_manager_message() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture failure'; END $$;
         CREATE TRIGGER fail_manager_message AFTER INSERT ON entity_messages FOR EACH ROW EXECUTE FUNCTION fail_manager_message()`,
          );
          try {
            await remove(first).expect(500);
            await leave(ama).expect(500);
          } finally {
            await db.query(
              'DROP TRIGGER fail_manager_message ON entity_messages; DROP FUNCTION fail_manager_message()',
            );
          }
          expect(await entity()).toEqual({ count: 2, status: 'claimed' });
          expect(
            (
              await db.query('SELECT state FROM entity_claims WHERE id=$1', [
                first,
              ])
            )[0],
          ).toEqual({ state: 'approved' });
          expect(await record()).toEqual([]);
        });

        it('serializes two managers stopping at once: one ends the profile, never below zero', async () => {
          await manager(ama, 'Ama Owusu', 30);
          await manager(ben, 'Ben Kariuki', 10);
          const results = await Promise.all([leave(ama), leave(ben)]);
          expect(results.map((r) => r.status)).toEqual([200, 200]);
          expect(
            results
              .map((r) => (r.body as { lastManager: boolean }).lastManager)
              .sort(),
          ).toEqual([false, true]);
          expect(await entity()).toEqual({ count: 0, status: 'unclaimed' });
          expect((await record()).map((e) => e.key).sort()).toEqual([
            'last_manager_stopped',
            'manager_stopped',
          ]);
        });
      });

      describe('what /me tells each account', () => {
        it('lists the managers to a manager, with the date of another claim and the newest manager, and never who asked', async () => {
          await manager(ama, 'Ama Owusu', 30);
          await manager(ben, 'Ben Kariuki', 10);
          await waitingClaim(cleo);
          await waitingClaim(stranger, false);
          const body = await me(ama);
          expect(body).toEqual({
            state: 'manager',
            claimPending: true,
            claim: expect.objectContaining({
              state: 'approved',
              name: 'Ama Owusu',
            }),
            managers: [
              {
                name: 'Ama Owusu',
                role: 'Director',
                since: expect.any(String),
                you: true,
              },
              {
                name: 'Ben Kariuki',
                role: 'Director',
                since: expect.any(String),
                you: false,
              },
            ],
            claimWaitingSince: expect.any(String),
            secondManager: {
              name: 'Ben Kariuki',
              role: 'Director',
              since: expect.any(String),
            },
          });
          expect(Date.parse(body.claimWaitingSince as string)).toBeGreaterThan(
            Date.now() - 60_000,
          );
          expect(JSON.stringify(body)).not.toMatch(
            /Waiting Person|wait@|ben@|stake_test/,
          );
          // The newer manager is not told of the older one as a new arrival.
          expect((await me(ben)).secondManager).toBeNull();
          // A claim from the manager's own account is not "another account".
          await db.query(`DELETE FROM entity_claims WHERE stake_key=$1`, [
            cleo,
          ]);
          expect((await me(ama)).claimWaitingSince).toBeNull();
        });

        it('tells a removed manager when and why, names no reviewer, and keeps the old answers for everyone else', async () => {
          const first = await manager(ama, 'Ama Owusu', 30);
          await manager(ben, 'Ben Kariuki', 10);
          await remove(first).expect(200);
          const body = await me(ama);
          expect(body).toEqual({
            state: 'no_longer_manager',
            claimPending: false,
            removedAt: expect.any(String),
            reason: 'Left the company in May.',
          });
          expect(JSON.stringify(body)).not.toContain(reviewer);
          expect(await me(stranger)).toEqual({
            state: 'managed_by_another',
            claimPending: false,
          });
          expect(await me()).toEqual({
            state: 'not_signed_in',
            claimPending: false,
          });
          // A new claim from the removed account takes over the answer.
          await waitingClaim(ama);
          expect((await me(ama)).state).toBe('claim');
        });

        it('treats a manager who stopped as any other account', async () => {
          await manager(ama, 'Ama Owusu', 30);
          await manager(ben, 'Ben Kariuki', 10);
          await leave(ama).expect(200);
          expect(await me(ama)).toEqual({
            state: 'managed_by_another',
            claimPending: false,
          });
          await leave(ben).expect(200);
          expect(await me(ama)).toEqual({
            state: 'no_claim',
            claimPending: false,
          });
          expect(await me(ben)).toEqual({
            state: 'no_claim',
            claimPending: false,
          });
        });
      });

      describe('the Entities look-up', () => {
        it('answers 404 to anyone not on the list, signed out or a manager', async () => {
          await manager(ama, 'Ama Owusu', 30);
          for (const path of [
            '/entity-review/entities',
            '/entity-review/entities/kijani-labs',
          ])
            for (const account of [undefined, ama, stranger])
              await get(path, account)
                .expect(404)
                .expect('Cache-Control', 'no-store');
        });

        it('searches names as the directory does, with managers, links in force and what waits', async () => {
          await manager(ama, 'Ama Owusu', 30);
          await manager(ben, 'Ben Kariuki', 10);
          await link(1);
          await link(2, 'revoked');
          await waitingClaim(cleo);
          await waitingClaim(stranger, false);
          await db.query(
            `INSERT INTO entity_detail_changes(id,entity_id,field,old_value,new_value,submitted_by) VALUES($1,$2,'name','"Kijani Labs"','"Kijani"',$3)`,
            [randomUUID(), kijani, ama],
          );
          const page = (
            await get('/entity-review/entities?q=kijani', reviewer)
              .expect(200)
              .expect('Cache-Control', 'no-store')
          ).body as ReviewEntitiesPage;
          expect(page).toMatchObject({ totalItems: 1, currentPage: 1 });
          expect(page.data).toEqual([
            {
              entity: expect.objectContaining({
                id: kijani,
                slug: 'kijani-labs',
                name: 'Kijani Labs',
                kind: 'company',
                managers: 2,
                domain: 'kijani.example',
              }),
              linksInForce: 1,
              waiting: { claims: 2, changes: 1, ties: 0 },
            },
          ]);
          // The pattern is literal: `%` and `_` match nothing here.
          for (const q of ['%', '_ijani'])
            expect(
              (
                await get(
                  `/entity-review/entities?q=${encodeURIComponent(q)}`,
                  reviewer,
                ).expect(200)
              ).body.totalItems,
            ).toBe(0);
          const pages = await Promise.all(
            [1, 2].map(
              async (n) =>
                (
                  await get(
                    `/entity-review/entities?pageSize=2&page=${n}`,
                    reviewer,
                  ).expect(200)
                ).body as ReviewEntitiesPage,
            ),
          );
          expect(pages[0].totalItems).toBeGreaterThan(3);
          expect(pages.map((p) => p.data.length)).toEqual([2, 2]);
          const names = pages.flatMap((p) =>
            p.data.map((row) => row.entity.name.toLowerCase()),
          );
          expect(names).toEqual([...names].sort());
          expect(new Set(names).size).toBe(4);
          await get('/entity-review/entities?page=0', reviewer).expect(400);
        });

        it('shows one entity: links in force with their id, ended links with their reason, managers by claim, and tied actions on this network', async () => {
          const first = await manager(ama, 'Ama Owusu', 30);
          const second = await manager(ben, 'Ben Kariuki', 10);
          const live = await link(1);
          const revoked = await link(2, 'revoked');
          const withdrawn = await link(3, 'withdrawn');
          const detail = (
            await get('/entity-review/entities/kijani', reviewer)
              .expect(200)
              .expect('Cache-Control', 'no-store')
          ).body as ReviewEntityDetail;
          expect(detail.entity).toMatchObject({
            id: kijani,
            slug: 'kijani-labs',
            managers: 2,
          });
          expect(detail.status).toBe('claimed_wallet_linked');
          expect(detail.linksInForce).toEqual(
            JSON.parse(
              JSON.stringify(
                await readPublicLinks(db, kijani, 'preview', gateway),
              ),
            ),
          );
          expect(detail.linksInForce.map((l) => l.id)).toEqual([live]);
          expect(
            detail.endedLinks
              .map((l) => [l.id, l.state, l.endedBy, l.reason])
              .sort(),
          ).toEqual(
            [
              [revoked, 'revoked', 'Lido Nation', 'Key compromised.'],
              [withdrawn, 'withdrawn', 'The entity', 'Rotated keys.'],
            ].sort(),
          );
          expect(detail.endedLinks[0]).toMatchObject({
            stakeAddress: expect.stringMatching(/^stake_test/),
            action: {
              ref: expect.any(String),
              id: expect.stringMatching(/^gov_action1/),
            },
            endedAt: expect.any(String),
          });
          expect(detail.managers).toEqual([
            {
              claimId: first,
              name: 'Ama Owusu',
              role: 'Director',
              approvedAt: expect.any(String),
            },
            {
              claimId: second,
              name: 'Ben Kariuki',
              role: 'Director',
              approvedAt: expect.any(String),
            },
          ]);
          expect(JSON.stringify(detail.managers)).not.toMatch(/@|stake_test/);
          expect(detail.actions).toEqual([
            {
              ref: ref(2),
              id: expect.stringMatching(/^gov_action1/),
              title: null,
              basis: 'lido_nation',
              recordedOn: '2026-11-02',
            },
            {
              ref: ref(1),
              id: expect.stringMatching(/^gov_action1/),
              title: 'Fund the Kijani node',
              basis: 'action_metadata',
              recordedOn: '2026-11-01',
            },
          ]);
          expect(detail.waiting).toEqual({ claims: 0, changes: 0, ties: 0 });
          await get('/entity-review/entities/no-such-entity', reviewer).expect(
            404,
          );
          await get('/entity-review/entities/Not_A_Slug', reviewer).expect(400);
        });

        it('shows no manager once the last one is removed, and the links still in force', async () => {
          const only = await manager(ama, 'Ama Owusu', 30);
          await link(1);
          await remove(only).expect(200);
          const detail = (
            await get('/entity-review/entities/kijani-labs', reviewer).expect(
              200,
            )
          ).body as ReviewEntityDetail;
          expect(detail).toMatchObject({
            status: 'unclaimed',
            managers: [],
            entity: { managers: 0 },
          });
          expect(detail.linksInForce).toHaveLength(1);
        });
      });
    });
  },
);
