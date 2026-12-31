import { EntityAwardsModule } from '../src/entity-registry/entity-awards.module';
import { fakeEntityAwardsModule } from './entity-awards.fake';
import { EntityClaimEnded1796424600000 } from '../src/migrations/1796424600000-EntityClaimEnded';
import { EntityMessages } from '../src/entity-messages/entity-messages';
import { EntityMessages1796424300000 } from '../src/migrations/1796424300000-EntityMessages';
import { EntityReviewQueues1796424400000 } from '../src/migrations/1796424400000-EntityReviewQueues';
import { EntityDisputes1796422000000 } from '../src/migrations/1796422000000-EntityDisputes';
import type {
  EntityProfile,
  PublicEntityRecord,
} from '../src/entity-registry/entity-profile.contract';
import type { DetailChange } from '../src/entity-details/entity-details.contract';
import { Jimp } from 'jimp';
import { Readable } from 'node:stream';
import { PrivateUploadStore } from '../src/attachment/private-upload.store';
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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
import { EntityDetailsModule } from '../src/entity-details/entity-details.module';
import { EntityProfileController } from '../src/entity-registry/entity-profile.controller';
import { EntityProfileService } from '../src/entity-registry/entity-profile.service';
import { EntityFundsService } from '../src/entity-registry/entity-funds.service';
import { GovernanceService } from '../src/governance/governance.service';
import { GatewayActions } from '../src/governance/gateway-actions';
import { GatewayActionsModule } from '../src/governance/gateway-actions.module';
import { fakeGateway, fakeGatewayModule } from './gateway-actions.fake';
import { EntityReviewerPolicy } from '../src/auth/entity-reviewer.policy';
import { JwtStrategy } from '../src/auth/strategies/jwt.strategy';
import {
  configureSessionSecurity,
  SESSION_COOKIE,
} from '../src/auth/session-cookie';
import { EntityRegistry1796400000000 } from '../src/migrations/1796400000000-EntityRegistry';
import { EntityMerges1796425500000 } from '../src/migrations/1796425500000-EntityMerges';
import { EntityReviewAudit1796421000000 } from '../src/migrations/1796421000000-EntityReviewAudit';
import { EntityClaims1796422000000 } from '../src/migrations/1796422000000-EntityClaims';
import { EntityProfileProvenance1796412000000 } from '../src/migrations/1796412000000-EntityProfileProvenance';
import { EntityDetails1796423000000 } from '../src/migrations/1796423000000-EntityDetails';
import { EntityRecordTemplates1796424200000 } from '../src/migrations/1796424200000-EntityRecordTemplates';
import { EntityWalletLinks1796424000000 } from '../src/migrations/1796424000000-EntityWalletLinks';
import catalogue from '../src/entity-registry/data/public-record-2026-11-19.json';

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const actors = [1, 2, 3, 4].map((n) =>
  bech32.encode(
    'stake_test',
    bech32.toWords(Uint8Array.from([0xe0, ...new Array<number>(28).fill(n)])),
  ),
);
const objects = new Map<string, Buffer>();
let failPut = false;
const store = {
  put: (key: string, bytes: Buffer) => {
    if (failPut) throw new Error('fixture storage unavailable');
    objects.set(key, bytes);
  },
  get: (key: string) => Readable.from(objects.get(key)),
  remove: (key: string) => {
    objects.delete(key);
  },
};
const origin = 'https://preview.1694.io';
const gateway = fakeGateway();

describe.skipIf(!url)('entity edit details HTTP and PostgreSQL', () => {
  let db: DataSource, admin: DataSource, app: INestApplication;
  const schema = `details_${randomUUID().replaceAll('-', '')}`;
  const jwt = new JwtService({ secret: 'details-test-only' });
  const config = new ConfigService({
    CARDANO_NETWORK: 'preview',
    JWT_SECRET: 'details-test-only',
  });
  const http = () => request(app.getHttpServer() as Server);
  const cookie = (i: number) =>
    `${SESSION_COOKIE}=${jwt.sign({ sub: i + 1, stakeKey: actors[i], loginMethod: 'hot_wallet', browserWalletChallengeVerified: true }, { expiresIn: '1h' })}`;
  const patch = (i = 1, slug = 'detail-test') =>
    http()
      .patch(`/entities/${slug}/details`)
      .set('Origin', origin)
      .set('Cookie', cookie(i));
  const ownBody = async () =>
    (
      await http()
        .get('/entities/detail-test/details')
        .set('Cookie', cookie(1))
        .expect(200)
    ).body as { changes: DetailChange[] };
  const profile = async () =>
    (await http().get('/entities/detail-test').expect(200))
      .body as EntityProfile;
  const logoChange = async () => {
    const change = (await ownBody()).changes.find(
      (c) => c.field === 'logo' && c.state === 'pending',
    );
    return { ...change, newValue: change.newValue as { light: string } };
  };
  /** One change decided through the entity's batch route, the only reviewer write. */
  const decide = (id: string, decision = 'approve', extra = {}) =>
    http()
      .post('/entity-review/details/entities/ent_detail_test/decisions')
      .set('Origin', origin)
      .set('Cookie', cookie(0))
      .send({
        changes: [
          {
            id,
            decision: decision === 'decline' ? 'refuse' : decision,
            ...extra,
          },
        ],
      });
  beforeAll(async () => {
    admin = await new DataSource({ type: 'postgres', url }).initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url,
      extra: { options: `-c search_path=${schema}` },
    }).initialize();
    await db.transaction(async (m) => {
      await m.query(
        'CREATE TABLE funding_groups(slug text PRIMARY KEY,position integer DEFAULT 1,record jsonb DEFAULT \'{"name":"Test"}\')',
      );
      for (const slug of new Set(catalogue.entities.flatMap((e) => e.groups)))
        await m.query('INSERT INTO funding_groups(slug) VALUES($1)', [slug]);
      await new EntityRegistry1796400000000().up(m as never);
      await new EntityMerges1796425500000().up(m as never);
      await new EntityProfileProvenance1796412000000().up(m as never);
      await new EntityReviewAudit1796421000000().up(m as never);
      await new EntityClaims1796422000000().up(m as never);
      await new EntityDetails1796423000000().up(m as never);
      await new EntityWalletLinks1796424000000().up(m as never);
      await new EntityRecordTemplates1796424200000().up(m as never);
      await new EntityDisputes1796422000000().up(m as never);
      await new EntityMessages1796424300000().up(m as never);
      await new EntityReviewQueues1796424400000().up(m as never);
      await new EntityClaimEnded1796424600000().up(m as never);
      await m.query(`INSERT INTO entities(id,slug,kind,approved_claim_count) VALUES('ent_detail_test','detail-test','company',2);
        INSERT INTO entity_slugs VALUES('detail-test','ent_detail_test');
        INSERT INTO entity_details VALUES('ent_detail_test','name','"Original"','public_record',CURRENT_DATE,'Public record');
        INSERT INTO entity_groups SELECT 'ent_detail_test',slug FROM funding_groups LIMIT 1;
        CREATE TABLE upload_object_delete(object_key text PRIMARY KEY,created_at timestamptz NOT NULL);`);
      for (const i of [1, 3])
        await m.query(
          `INSERT INTO entity_claims(id,entity_id,stake_key,code,name,role,email,published_code_url,authorised,state,email_confirmed_at,decided_at,checked_domain) VALUES($1,'ent_detail_test',$2,$3,'Private Person','Director','secret@example.org','https://example.org/code',true,'approved',now()-$4*interval '1 day',now()-$4*interval '1 day',$5)`,
          [
            randomUUID(),
            actors[i],
            `claim-${i}`,
            5 - i,
            i === 1 ? 'example.org' : 'old.example.org',
          ],
        );
    });
    const source = Object.create(db) as DataSource;
    source.getRepository = (() => ({
      findOne: ({ where }: { where: { id: number; stakeKey: string } }) =>
        actors[where.id - 1] === where.stakeKey
          ? { id: where.id, stakeKey: where.stakeKey }
          : null,
    })) as never;
    const module = await Test.createTestingModule({
      imports: [EntityDetailsModule],
      controllers: [EntityProfileController],
      providers: [
        JwtStrategy,
        ConfigService,
        EntityProfileService,
        { provide: GovernanceService, useValue: { getChainEpoch: () => 700 } },
        { provide: EntityFundsService, useValue: {} },
        { provide: GatewayActions, useValue: gateway },
      ],
    })
      .overrideModule(EntityAwardsModule)
      .useModule(fakeEntityAwardsModule())
      .overrideModule(GatewayActionsModule)
      .useModule(fakeGatewayModule(gateway))
      .overrideProvider(PrivateUploadStore)
      .useValue(store)
      .overrideProvider(ConfigService)
      .useValue(config)
      .overrideProvider(EntityReviewerPolicy)
      .useValue(
        new EntityReviewerPolicy(config, {
          mainnet: [],
          preview: [actors[0]],
          preprod: [],
        }),
      )
      .useMocker((token) =>
        token === getDataSourceToken() ? source : undefined,
      )
      .compile();
    app = module.createNestApplication();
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
  it('only approved managers may edit, read pending changes or upload, including a second manager', async () => {
    await patch(2)
      .send({ description: 'forged', stakeKey: actors[1] })
      .expect(404);
    await patch(0).send({ description: 'reviewer is not manager' }).expect(404);
    await patch(2)
      .send({ description: 'a'.repeat(281) })
      .expect(404);
    await patch(1, 'unknown').send({ description: 'missing' }).expect(404);
    await http()
      .patch('/entities/detail-test/details')
      .set('Origin', origin)
      .send({ description: 'signed out' })
      .expect(401);
    await http()
      .get('/entities/detail-test/details')
      .set('Cookie', cookie(2))
      .expect(404);
    await patch(3).send({ x: 'https://x.com/second' }).expect(200);
  });
  it('publishes verbatim description/socials now; queues identity edits, with safe public Records', async () => {
    await patch()
      .send({
        description: '  As written\nnever translated  ',
        github: 'https://github.com/entity',
        name: 'Pending Name',
        website: 'https://new.example.org',
      })
      .expect(200);
    const publicProfile = await profile();
    expect(publicProfile.identity.name.value).toBe('Original');
    expect(publicProfile.identity.description).toMatchObject({
      value: '  As written\nnever translated  ',
      source: 'entity',
      recordedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) as string,
    });
    expect(JSON.stringify(publicProfile)).not.toContain('Pending Name');
    const own = await ownBody();
    expect(own.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          field: 'name',
          oldValue: 'Original',
          newValue: 'Pending Name',
          state: 'pending',
          submittedAt: expect.any(String) as string,
        }),
      ]),
    );
    const records = (
      (await http().get('/entities/detail-test/record').expect(200)).body as {
        data: PublicEntityRecord[];
      }
    ).data;
    expect(records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ change: 'Description changed' }),
      ]),
    );
    expect(records).not.toContainEqual(
      expect.objectContaining({ change: 'Name changed' }),
    );
    expect(JSON.stringify(records)).not.toMatch(
      /stake_test|Pending Name|secret/,
    );
    const queue = await http()
      .get('/entity-review/details')
      .set('Cookie', cookie(0))
      .expect(200);
    // One item is one entity's changes, shown by its public name and address.
    expect(queue.body).toEqual({
      data: [
        {
          entity: {
            id: 'ent_detail_test',
            slug: 'detail-test',
            name: 'Original',
            kind: 'company',
            initials: 'OR',
            logo: null,
            managers: 2,
            domain: null,
          },
          checkedDomains: ['example.org', 'old.example.org'],
          submittedAt: expect.any(String) as string,
          changes: [
            expect.objectContaining({ field: 'name', state: 'pending' }),
            expect.objectContaining({ field: 'website', state: 'pending' }),
          ],
        },
      ],
      totalItems: 1,
      totalChanges: 2,
      currentPage: 1,
      itemsPerPage: 24,
      totalPages: 1,
    });
    await http()
      .get('/entity-review/details')
      .set('Cookie', cookie(1))
      .expect(404);
  });
  it('has no one-change route: the screens save an entity’s changes together', async () => {
    const change = (await ownBody()).changes.find(
      (c: { state: string }) => c.state === 'pending',
    );
    await http()
      .post(`/entity-review/details/${change.id}/decide`)
      .set('Origin', origin)
      .set('Cookie', cookie(0))
      .send({ decision: 'approve' })
      .expect(404);
    expect(
      (await ownBody()).changes.find((c: { id: string }) => c.id === change.id)
        .state,
    ).toBe('pending');
  });
  it('supersedes each pending field, rejects stale/double decisions and publishes only approval', async () => {
    const before = (await ownBody()).changes.find(
      (c: { field: string; state: string }) =>
        c.field === 'name' && c.state === 'pending',
    );
    await patch().send({ name: 'Approved Name' }).expect(200);
    await decide(before.id).expect(409);
    const pending = (await ownBody()).changes.filter(
      (c: { field: string; state: string }) =>
        c.field === 'name' && c.state === 'pending',
    );
    expect(pending).toHaveLength(1);
    const results = await Promise.all([
      decide(pending[0].id),
      decide(pending[0].id),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const publicProfile = await profile();
    expect(publicProfile.identity.name).toMatchObject({
      value: 'Approved Name',
      source: 'entity',
    });
    const record = (
      await http().get('/entities/detail-test/record').expect(200)
    ).body as { data: PublicEntityRecord[] };
    expect(record.data).toContainEqual(
      expect.objectContaining({
        key: 'name_changed',
        params: { old: 'Original', new: 'Approved Name' },
        author: 'The entity',
      }),
    );
    expect(JSON.stringify(record)).not.toMatch(/stake_test|Pending Name/);
    expect(publicProfile.slug).toBe('detail-test');
    expect(
      await db.query(
        "SELECT * FROM entity_review_audit WHERE decision='detail_approve'",
      ),
    ).toHaveLength(1);
  });
  it('refusal preserves public value and tells managers why, never public visitors', async () => {
    const change = (await ownBody()).changes.find(
      (c: { field: string; state: string }) =>
        c.field === 'website' && c.state === 'pending',
    );
    const [before] = await db.query<{ count: string }[]>(
      'SELECT count(*) FROM entity_records',
    );
    await decide(change.id, 'decline', { reason: ' ' }).expect(422);
    await decide(change.id, 'decline').expect(422);
    await decide(change.id, 'decline', {
      reason: 'Private refusal reason',
    }).expect(200);
    expect((await ownBody()).changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: change.id,
          state: 'declined',
          reason: 'Private refusal reason',
        }),
      ]),
    );
    const publicProfile = await profile();
    expect(
      publicProfile.identity.links.some(
        (v: { value: string }) => v.value === 'https://new.example.org',
      ),
    ).toBe(false);
    expect(
      JSON.stringify((await http().get('/entities/detail-test/record')).body),
    ).not.toContain('Private refusal reason');
    expect(await db.query('SELECT count(*) FROM entity_records')).toEqual([
      before,
    ]);
    expect(
      await db.query(
        `SELECT record_id FROM entity_review_audit WHERE decision='detail_decline' AND details->>'changeId'=$1`,
        [change.id],
      ),
    ).toEqual([{ record_id: null }]);
  });
  it('invalid inputs and a failed final audit insert roll back the entire save/decision', async () => {
    await patch()
      .send({ description: 'bad', github: 'http://github.com/person' })
      .expect(400);
    const before = (await profile()).identity.description;
    await db.query(`CREATE FUNCTION fail_detail_record() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture failure'; END $$;
      CREATE TRIGGER fail_detail_record BEFORE INSERT ON entity_records FOR EACH ROW EXECUTE FUNCTION fail_detail_record();`);
    await patch()
      .send({ description: 'must roll back', name: 'rollback pending' })
      .expect(500);
    await db.query('DROP TRIGGER fail_detail_record ON entity_records');
    expect((await profile()).identity.description).toEqual(before);
    await patch().send({ name: 'must stay pending' }).expect(200);
    const change = (await ownBody()).changes.find(
      (c: { field: string; state: string }) =>
        c.field === 'name' && c.state === 'pending',
    );
    await db.query(
      `CREATE TRIGGER fail_detail_audit BEFORE INSERT ON entity_review_audit FOR EACH ROW EXECUTE FUNCTION fail_detail_record()`,
    );
    await decide(change.id).expect(500);
    await db.query('DROP TRIGGER fail_detail_audit ON entity_review_audit');
    expect((await profile()).identity.name.value).toBe('Approved Name');
    expect((await ownBody()).changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: change.id, state: 'pending' }),
      ]),
    );
  });
  it('logo errors name the field and change nothing, including consent and parser size limits', async () => {
    const png = await new Jimp({ width: 256, height: 256 }).getBuffer(
      'image/png',
    );
    const noConsent = await patch().attach('logo', png, 'logo.png').expect(400);
    expect(
      (noConsent.body as { issues: { path: string }[] }).issues[0].path,
    ).toBe('logo');
    for (const [bytes, name] of [
      [Buffer.from('<svg width="256" height="256"/>'), 'logo.svg'],
      [Buffer.from('not PNG'), 'logo.png'],
      [
        await new Jimp({ width: 256, height: 255 }).getBuffer('image/png'),
        'small.png',
      ],
    ] as const) {
      const result = await patch()
        .field('logoRights', 'true')
        .field('description', 'invalid logo must roll back')
        .attach('logo', bytes, name)
        .expect(400);
      expect(
        (result.body as { issues: { path: string }[] }).issues[0].path,
      ).toBe('logo');
    }
    const huge = await patch()
      .field('logoRights', 'true')
      .attach('logo', Buffer.alloc(1_000_001), 'huge.png')
      .expect(413);
    expect((huge.body as { issues: { path: string }[] }).issues[0].path).toBe(
      'logo',
    );
    expect(objects.size).toBe(0);
  });
  it('pending and refused logos are private; approval makes only the current logo public', async () => {
    const png = await new Jimp({
      width: 256,
      height: 256,
      color: 0xffffffff,
    }).getBuffer('image/png');
    await patch()
      .field('logoRights', 'true')
      .attach('logo', png, 'logo.png')
      .expect(200);
    const pending = await logoChange();
    const path = pending.newValue.light;
    await http().get(path).expect(404);
    await http().get(path).set('Cookie', cookie(2)).expect(404);
    for (const i of [0, 1, 3]) {
      const res = await http().get(path).set('Cookie', cookie(i)).expect(200);
      expect(res.headers['content-type']).toBe('image/png');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cache-control']).toBe('no-store');
    }
    expect((await profile()).identity.logo).toBeNull();
    const [rights] = await db.query<
      { rights_statement: string; rights_accepted_at: Date }[]
    >('SELECT rights_statement,rights_accepted_at FROM entity_logos');
    expect(rights.rights_statement).toBe(
      'I have the right to use this logo, and 1694.io may show it.',
    );
    expect(rights.rights_accepted_at).toBeInstanceOf(Date);
    await decide(pending.id, 'decline', { reason: 'Wrong logo' }).expect(200);
    await http().get(path).expect(404);
    await patch()
      .field('logoRights', 'true')
      .attach('logo', png, 'logo.png')
      .expect(200);
    const next = await logoChange();
    await decide(next.id).expect(200);
    const record = (
      await http().get('/entities/detail-test/record').expect(200)
    ).body as { data: PublicEntityRecord[] };
    expect(record.data).toContainEqual(
      expect.objectContaining({
        key: 'logo_added',
        params: {},
        author: 'The entity',
      }),
    );
    await http().get(next.newValue.light).expect(200);
    expect((await profile()).identity.logo.value.light).toBe(
      next.newValue.light,
    );
    await http().get(path).expect(404);
    expect(await db.query('SELECT * FROM upload_object_delete')).toHaveLength(
      0,
    );
  });
  it('storage or SQL failure keeps mixed edits atomic and leaves a durable deletion intent', async () => {
    const png = await new Jimp({ width: 256, height: 256 }).getBuffer(
      'image/png',
    );
    const [before] = await db.query<{ count: string }[]>(
      'SELECT count(*) FROM entity_logos',
    );
    failPut = true;
    await patch()
      .field('description', 'storage failure must not publish')
      .field('logoRights', 'true')
      .attach('logo', png, 'logo.png')
      .expect(500);
    failPut = false;
    const [after] = await db.query<{ count: string }[]>(
      'SELECT count(*) FROM entity_logos',
    );
    expect(after.count).toBe(before.count);
    expect((await profile()).identity.description.value).not.toBe(
      'storage failure must not publish',
    );
    expect(await db.query('SELECT * FROM upload_object_delete')).toHaveLength(
      1,
    );
  });
  it('cancelling a pending identity edit does not write a Record entry and old ids cannot be approved', async () => {
    await patch().send({ website: 'https://cancel.example.org' }).expect(200);
    const pending = (await ownBody()).changes.find(
      (c) => c.field === 'website' && c.state === 'pending',
    );
    await patch().send({ name: 'Temporary pending name' }).expect(200);
    const [before] = await db.query<{ count: string }[]>(
      "SELECT count(*) FROM entity_records WHERE entity_id='ent_detail_test'",
    );
    await patch().send({ name: 'Approved Name' }).expect(200);
    const [after] = await db.query<{ count: string }[]>(
      "SELECT count(*) FROM entity_records WHERE entity_id='ent_detail_test'",
    );
    expect(Number(after.count)).toBe(Number(before.count));
    expect(
      (await ownBody()).changes.filter(
        (c) => c.field === 'name' && c.state === 'pending',
      ),
    ).toHaveLength(0);
    // Distinct fields remain independent.
    await decide(pending.id).expect(200);
    const record = (
      await http().get('/entities/detail-test/record').expect(200)
    ).body as { data: PublicEntityRecord[] };
    expect(record.data).toContainEqual(
      expect.objectContaining({
        key: 'website_changed',
        params: { old: null, new: 'https://cancel.example.org' },
        author: 'The entity',
      }),
    );
  });
  const png = () =>
    new Jimp({ width: 256, height: 256, color: 0xffffffff }).getBuffer(
      'image/png',
    );
  const askForAll = async (name: string) => {
    await patch()
      .field('name', name)
      .field(
        'website',
        `https://${name.toLowerCase().replaceAll(' ', '-')}.example.org`,
      )
      .field('logoRights', 'true')
      .attach('logo', await png(), 'logo.png')
      .expect(200);
    const pending = (await ownBody()).changes.filter(
      (c) => c.state === 'pending',
    );
    const by = (field: string) => pending.find((c) => c.field === field).id;
    return { name: by('name'), website: by('website'), logo: by('logo') };
  };
  const decideAll = (changes: unknown[], entityId = 'ent_detail_test', i = 0) =>
    http()
      .post(`/entity-review/details/entities/${entityId}/decisions`)
      .set('Origin', origin)
      .set('Cookie', cookie(i))
      .send({ changes });
  const state = async (ids: string[]) =>
    (
      await db.query<{ state: string }[]>(
        'SELECT state FROM entity_detail_changes WHERE id = ANY($1::uuid[]) ORDER BY id',
        [ids],
      )
    ).map((row) => row.state);
  it('saves one entity’s decisions together: two approved and one refused', async () => {
    const ids = await askForAll('Batch Name');
    const queue = await http()
      .get('/entity-review/details')
      .set('Cookie', cookie(0))
      .expect(200);
    const [group] = (
      queue.body as { data: Array<{ changes: Array<{ id: string }> }> }
    ).data;
    expect(group.changes.map((c) => c.id).sort()).toEqual(
      Object.values(ids).sort(),
    );
    await db.query('DELETE FROM entity_messages');
    const [records] = await db.query<{ count: string }[]>(
      'SELECT count(*) FROM entity_records',
    );
    // The managers are looked up once for the whole save, not once per change.
    const managers = vi.spyOn(EntityMessages, 'managers');
    try {
      await decideAll([
        { id: ids.name, decision: 'approve' },
        { id: ids.website, decision: 'approve' },
        { id: ids.logo, decision: 'refuse', reason: 'Not your logo.' },
      ]).expect(200);
      expect(managers).toHaveBeenCalledTimes(1);
    } finally {
      managers.mockRestore();
    }
    expect(await state(Object.values(ids))).toEqual(
      expect.arrayContaining(['approved', 'approved', 'declined']),
    );
    const publicProfile = await profile();
    expect(publicProfile.identity.name.value).toBe('Batch Name');
    expect(
      publicProfile.identity.links.some(
        (link: { value: string }) =>
          link.value === 'https://batch-name.example.org',
      ),
    ).toBe(true);
    const record = (
      await http().get('/entities/detail-test/record').expect(200)
    ).body as { data: PublicEntityRecord[] };
    expect(record.data.slice(0, 2)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'name_changed', author: 'The entity' }),
        expect.objectContaining({
          key: 'website_changed',
          author: 'The entity',
        }),
      ]),
    );
    const [after] = await db.query<{ count: string }[]>(
      'SELECT count(*) FROM entity_records',
    );
    expect(Number(after.count)).toBe(Number(records.count) + 2);
    expect(JSON.stringify(record)).not.toContain('Not your logo.');
    const messages = await db.query<
      { template_key: string; template_values: Record<string, string> }[]
    >('SELECT template_key, template_values FROM entity_messages');
    expect(
      messages
        .map((m) => `${m.template_key}:${m.template_values.field}`)
        .sort(),
    ).toEqual([
      'detail_approved:name',
      'detail_approved:name',
      'detail_approved:website',
      'detail_approved:website',
      'detail_refused:logo',
      'detail_refused:logo',
    ]);
    expect(
      (
        await http()
          .get('/entity-review/details')
          .set('Cookie', cookie(0))
          .expect(200)
      ).body,
    ).toMatchObject({ data: [], totalItems: 0, totalChanges: 0 });
  });
  it('a failure on the third decision leaves all three waiting, with nothing written', async () => {
    const ids = await askForAll('Rolled Back');
    await db.query('DELETE FROM entity_messages');
    const before = await profile();
    const [records] = await db.query<{ count: string }[]>(
      'SELECT count(*) FROM entity_records',
    );
    const [audit] = await db.query<{ count: string }[]>(
      'SELECT count(*) FROM entity_review_audit',
    );
    await db.query(`CREATE FUNCTION fail_third_decision() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced failure'; END $$;
      CREATE TRIGGER fail_third_decision BEFORE INSERT ON entity_messages FOR EACH ROW WHEN (NEW.template_key='detail_refused') EXECUTE FUNCTION fail_third_decision();`);
    try {
      await decideAll([
        { id: ids.name, decision: 'approve' },
        { id: ids.website, decision: 'approve' },
        { id: ids.logo, decision: 'refuse', reason: 'Not your logo.' },
      ]).expect(500);
    } finally {
      await db.query(
        'DROP TRIGGER fail_third_decision ON entity_messages; DROP FUNCTION fail_third_decision()',
      );
    }
    expect(await state(Object.values(ids))).toEqual([
      'pending',
      'pending',
      'pending',
    ]);
    expect((await profile()).identity).toEqual(before.identity);
    expect(await db.query('SELECT count(*) FROM entity_records')).toEqual([
      records,
    ]);
    expect(await db.query('SELECT count(*) FROM entity_review_audit')).toEqual([
      audit,
    ]);
    expect(await db.query('SELECT id FROM entity_messages')).toEqual([]);
  });
  it('refuses the whole save for a change that is not waiting, a missing reason or a non-reviewer', async () => {
    const pending = (await ownBody()).changes.filter(
      (c) => c.state === 'pending',
    );
    expect(pending).toHaveLength(3);
    const decided = (await ownBody()).changes.find(
      (c) => c.state === 'approved',
    );
    const all = pending.map((c) => ({ id: c.id, decision: 'approve' }));
    for (const changes of [
      [{ id: decided.id, decision: 'approve' }, ...all.slice(1)],
      [...all.slice(1), { id: randomUUID(), decision: 'approve' }],
    ])
      await decideAll(changes).expect(409);
    await decideAll(all, 'ent_no_such_entity').expect(404);
    await decideAll([{ id: pending[0].id, decision: 'refuse' }]).expect(422);
    await decideAll([
      { id: pending[0].id, decision: 'refuse', reason: '  ' },
    ]).expect(422);
    await decideAll([]).expect(400);
    await decideAll([all[0], all[0]]).expect(400);
    await decideAll([
      { id: pending[0].id, decision: 'decline', reason: 'x' },
    ]).expect(400);
    for (const i of [1, 2])
      await decideAll(all, 'ent_detail_test', i).expect(404);
    await http()
      .post('/entity-review/details/entities/ent_detail_test/decisions')
      .set('Origin', origin)
      .send({ changes: all })
      .expect(404);
    expect(await state(pending.map((c) => c.id))).toEqual([
      'pending',
      'pending',
      'pending',
    ]);
  });
  it('migration rolls down and up without deleting the public Record', async () => {
    const [before] = await db.query<{ count: string }[]>(
      'SELECT count(*) FROM entity_records',
    );
    await db.transaction(async (m) => {
      await new EntityDetails1796423000000().down(m as never);
      await new EntityDetails1796423000000().up(m as never);
    });
    expect(await db.query('SELECT * FROM entity_detail_changes')).toHaveLength(
      0,
    );
    const [after] = await db.query<{ count: string }[]>(
      'SELECT count(*) FROM entity_records',
    );
    expect(after.count).toBe(before.count);
  });
});
