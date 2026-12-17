import { RuntimeConfigService } from '../src/runtime-config/runtime-config.service';
import type { BackendRuntimeSettingId } from '../src/runtime-config/runtime-settings.contract';
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { CommunityFeedbackModule } from '../src/community-feedback/community-feedback.module';
import { configureInteractionBodies } from '../src/interactions/interaction-bodies';
import { configureSessionSecurity } from '../src/auth/session-cookie';
import { CommunityFeedback1797001000000 } from '../src/migrations/1797001000000-CommunityFeedback';
import { CommunityFeedbackContacts1797001001000 } from '../src/migrations/1797001001000-CommunityFeedbackContacts';
import { FeedbackContactService } from '../src/community-feedback/feedback-contact.service';

const mail = vi.hoisted(() => vi.fn());
vi.mock(
  '../src/entity-messages/entity-mail-transport',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('../src/entity-messages/entity-mail-transport')
    >()),
    sendEntityMail: mail,
  }),
);

const url =
  process.env.ENTITIES_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
const root = '/footer/community-feedback';
const project = 'voltaire/www.1694.io';
const publicUrl = (iid: number) =>
  `https://gitlab.2lovelaces.io/${project}/-/work_items/${iid}`;
const input = (kind = 'bug') => ({
  kind,
  receiptId: randomUUID(),
  title: 'Issue title',
  details: 'Details',
});

describe.skipIf(!url)(
  'public footer feedback HTTP and PostgreSQL contract',
  () => {
    const schema = `feedback_${randomUUID().replaceAll('-', '')}`;
    let admin: DataSource, db: DataSource, app: INestApplication;
    let issues: {
      iid: number;
      web_url: string;
      confidential: boolean;
      state: 'opened' | 'closed';
      description: string;
      author: { id: number };
    }[];
    let mode: 'accept' | 'reject' | 'timeout' | 'unavailable';
    const config = new ConfigService({
      JWT_SECRET: 'test-secret',
      COMMUNITY_FEEDBACK_ENABLED: 'true',
      COMMUNITY_FEEDBACK_GITLAB_PROJECT: project,
      COMMUNITY_FEEDBACK_GITLAB_TOKEN: 'test-token',
      COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID: '88',
      COMMUNITY_FEEDBACK_MAIL_ENABLED: 'true',
      COMMUNITY_FEEDBACK_MAIL_TEXT_APPROVED: 'feedback-en-v1',
      COMMUNITY_FEEDBACK_MAIL_SECRET: 'private-test-signing-key-only-456789',
      COMMUNITY_FEEDBACK_MAIL_WEBHOOK_SECRET:
        'private-test-webhook-key-only-456789',
      COMMUNITY_FEEDBACK_MAIL_PAGE_URL:
        'https://preview.example.test/en/feedback/updates',
      CARDANO_NETWORK: 'preview',
      CLAIM_MAIL_SMTP_HOST: 'sandbox.smtp.mailtrap.io',
      CLAIM_MAIL_SMTP_PORT: '2525',
      CLAIM_MAIL_SMTP_USER: 'test-user',
      CLAIM_MAIL_SMTP_PASSWORD: 'test-password',
    });
    const origin = 'https://preview.example.test';
    const http = () =>
      request.agent(app.getHttpServer() as Server).set('Origin', origin);
    const upstream = vi.fn((address: string, opts: RequestInit) => {
      const requestUrl = new URL(address);
      expect(requestUrl.origin).toBe('https://gitlab.2lovelaces.io');
      expect(requestUrl.pathname).toBe(
        `/api/v4/projects/${encodeURIComponent(project)}/issues`,
      );
      expect(opts.redirect).toBe('error');
      if (mode === 'unavailable') return new Response(null, { status: 503 });
      if (opts.method === 'POST') {
        if (mode === 'reject')
          return new Response('private upstream body', { status: 401 });
        if (typeof opts.body !== 'string')
          throw new Error('Expected JSON body');
        const payload = JSON.parse(opts.body) as {
          description: string;
        };
        const iid = issues.length + 20;
        const issue = {
          iid,
          web_url: publicUrl(iid),
          confidential: false,
          state: 'opened' as const,
          description: payload.description,
          author: { id: 88 },
        };
        issues.push(issue);
        if (mode === 'timeout') throw new Error('private upstream failure');
        return Response.json(issue, { status: 201 });
      }
      const search = requestUrl.searchParams.get('search');
      const ids = requestUrl.searchParams.getAll('iids[]');
      return Response.json(
        issues.filter((issue) =>
          search
            ? issue.description.includes(search)
            : ids.includes(String(issue.iid)),
        ),
      );
    });

    const paused = new Set<BackendRuntimeSettingId>();
    const runtimeConfig = {
      isEnabled: (id: BackendRuntimeSettingId) => !paused.has(id),
    };
    beforeAll(async () => {
      admin = await new DataSource({ type: 'postgres', url }).initialize();
      await admin.query(`CREATE SCHEMA "${schema}"`);
      db = await new DataSource({
        type: 'postgres',
        url,
        extra: { options: `-c search_path=${schema}` },
      }).initialize();
      const runner = db.createQueryRunner();
      await new CommunityFeedback1797001000000().up(runner);
      await new CommunityFeedbackContacts1797001001000().up(runner);
      await runner.release();
      const testModule = await Test.createTestingModule({
        imports: [CommunityFeedbackModule],
      })
        .useMocker((token) =>
          token === getDataSourceToken()
            ? db
            : token === RuntimeConfigService
              ? runtimeConfig
              : token === ConfigService
                ? config
                : undefined,
        )
        .compile();
      app = testModule.createNestApplication({
        bodyParser: false,
        logger: false,
      });
      configureSessionSecurity(app, origin);
      configureInteractionBodies(app);
      await app.init();
    });
    beforeEach(async () => {
      paused.clear();
      await db.query(
        'TRUNCATE community_feedback_receipt, community_feedback_quota, community_feedback_contact, community_feedback_delivery',
      );
      issues = [];
      mode = 'accept';
      upstream.mockClear();
      mail.mockReset();
      vi.stubGlobal('fetch', upstream);
    });
    afterAll(async () => {
      vi.unstubAllGlobals();
      await app?.close();
      await db?.destroy();
      await admin?.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin?.destroy();
    });

    const email = 'private@example.test';
    const hook = 'private-test-webhook-key-only-456789';
    const tick = () => app.get(FeedbackContactService).sendQueuedMail();
    const token = (index: number, action: string) => {
      const text = (mail.mock.calls[index][1] as { text: string }).text;
      const url = text
        .split('\n')
        .find((line) => line.includes(`#action=${action}&token=`));
      expect(url).toBeDefined();
      return new URLSearchParams(new URL(url).hash.slice(1)).get('token');
    };
    const event = (action: string, updated_at = new Date().toISOString()) => ({
      object_kind: 'issue',
      project: { path_with_namespace: project },
      object_attributes: {
        iid: 20,
        action,
        updated_at,
        confidential: false,
        description: 'private note fixture',
      },
    });
    const postEvent = (input: object, key = hook) =>
      request(app.getHttpServer() as Server)
        .post(`${root}/mail/event`)
        .set('x-gitlab-token', key)
        .send(input);

    it('pauses direct intake and existing mail independently, then sends a queued verification once', async () => {
      const report = {
        ...input(),
        followUp: { email, resendKey: randomUUID() },
      };
      paused.add('feedback-intake');
      await http().post(root).send(report).expect(503);
      expect(upstream).not.toHaveBeenCalled();
      expect(
        await db.query('SELECT id FROM community_feedback_receipt'),
      ).toEqual([]);

      paused.clear();
      await http().post(root).send(report).expect(200);
      paused.add('feedback-mail');
      await postEvent(event('close'), 'wrong-secret').expect(404);
      // An authenticated hook is acknowledged but not recorded while paused.
      await postEvent(event('close')).expect(204);
      expect(
        await db.query('SELECT 1 FROM community_feedback_delivery'),
      ).toEqual([]);
      await tick();
      expect(mail).not.toHaveBeenCalled();
      expect(
        await db.query(
          'SELECT queued, attempts FROM community_feedback_contact',
        ),
      ).toEqual([{ queued: true, attempts: 0 }]);
      paused.clear();
      await tick();
      await tick();
      expect(mail).toHaveBeenCalledTimes(1);
      await postEvent(event('close'), 'wrong-secret').expect(404);
    });

    it('discards the rejected contact before a retry without email', async () => {
      const report = input();
      mode = 'reject';
      await http()
        .post(root)
        .send({ ...report, followUp: { email, resendKey: randomUUID() } })
        .expect(200, { state: 'retryable' });
      mode = 'accept';
      await http().post(root).send(report).expect(200);
      await tick();
      expect(mail).not.toHaveBeenCalled();
      expect(
        await db.query('SELECT 1 FROM community_feedback_contact'),
      ).toEqual([]);
    });

    it('honors stop links for uppercase receipt UUIDs', async () => {
      await http()
        .post(root)
        .send({
          ...input(),
          receiptId: 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA',
          followUp: { email, resendKey: randomUUID() },
        })
        .expect(200);
      await tick();
      await http()
        .post(`${root}/mail/stop`)
        .send({ token: token(0, 'stop') })
        .expect(204);
      expect(
        await db.query('SELECT 1 FROM community_feedback_contact'),
      ).toEqual([]);
    });

    it('keeps the email out of GitLab and receipts, verifies once, deduplicates updates and erases contact data on stop', async () => {
      const data = { ...input(), followUp: { email, resendKey: randomUUID() } };
      const receipt = await http().post(root).send(data).expect(200);
      expect(receipt.body).toEqual({
        state: 'confirmed',
        iid: 20,
        url: publicUrl(20),
      });
      expect(JSON.stringify(upstream.mock.calls)).not.toContain(email);
      expect(JSON.stringify(upstream.mock.calls)).not.toContain(
        data.followUp.resendKey,
      );
      const old = event('close');
      await postEvent(old, 'wrong').expect(404);
      await postEvent(old).expect(204);
      expect(mail).not.toHaveBeenCalled();
      await Promise.all([tick(), tick()]);
      expect(mail).toHaveBeenCalledTimes(1);
      const confirmToken = token(0, 'confirm');
      const stopToken = token(0, 'stop');
      await http()
        .post(`${root}/mail/confirm`)
        .send({ token: confirmToken })
        .expect(200, { confirmed: true });
      await http()
        .post(`${root}/mail/confirm`)
        .send({ token: confirmToken })
        .expect(200, { confirmed: false });
      await postEvent(old).expect(204);
      const update = event('reopen');
      await Promise.all([
        postEvent(update).expect(204),
        postEvent(update).expect(204),
      ]);
      expect(mail).toHaveBeenCalledTimes(1);
      await Promise.all([tick(), tick()]);
      expect(mail).toHaveBeenCalledTimes(2);
      const updateMail = mail.mock.calls[1][1] as { to: string; text: string };
      expect(updateMail.to).toBe(email);
      expect(updateMail.text).toContain(publicUrl(20));
      expect(JSON.stringify(mail.mock.calls[1][1])).not.toContain(
        'private note fixture',
      );
      await postEvent(event('close')).expect(204);
      await request(app.getHttpServer() as Server)
        .post(`${root}/mail/stop`)
        .set('x-gitlab-token', hook)
        .send({ token: stopToken })
        .expect(403);
      await http()
        .post(`${root}/mail/stop`)
        .send({ token: stopToken })
        .expect(204);
      await http()
        .post(`${root}/mail/stop`)
        .send({ token: stopToken })
        .expect(204);
      await postEvent(event('close')).expect(204);
      await tick();
      expect(mail).toHaveBeenCalledTimes(2);
      expect(
        await db.query('SELECT 1 FROM community_feedback_contact'),
      ).toEqual([]);
      expect(
        await db.query('SELECT 1 FROM community_feedback_delivery'),
      ).toEqual([]);
      await http()
        .post(`${root}/status`)
        .send({ receiptId: data.receiptId })
        .expect(200, receipt.body);
    });

    it('suppresses missing addresses, survives delivery failure, rate-limits resends and rejects expired tokens', async () => {
      await http().post(root).send(input()).expect(200);
      await tick();
      expect(mail).not.toHaveBeenCalled();
      const data = { ...input(), followUp: { email, resendKey: randomUUID() } };
      const receipt = await http().post(root).send(data).expect(200);
      mail.mockRejectedValueOnce(new Error('private mail provider diagnostic'));
      await tick();
      expect(mail).toHaveBeenCalledTimes(1);
      const first = token(0, 'confirm');
      const resend = {
        receiptId: data.receiptId,
        resendKey: data.followUp.resendKey,
      };
      await http().post(`${root}/mail/resend`).send(resend).expect(204);
      await tick();
      expect(mail).toHaveBeenCalledTimes(1);
      await db.query(
        `UPDATE community_feedback_contact SET sent_at = now() - interval '21 minutes', verify_until = now() - interval '1 second'`,
      );
      await db.query(
        `UPDATE community_feedback_quota SET window_start = now() - interval '21 minutes' WHERE bucket LIKE 'feedback-mail:%'`,
      );
      await http()
        .post(`${root}/mail/confirm`)
        .send({ token: first })
        .expect(200, { confirmed: false });
      await http()
        .post(`${root}/mail/resend`)
        .send({ ...resend, resendKey: randomUUID() })
        .expect(204);
      await tick();
      expect(mail).toHaveBeenCalledTimes(1);
      await http().post(`${root}/mail/resend`).send(resend).expect(204);
      await tick();
      expect(mail).toHaveBeenCalledTimes(2);
      expect(token(1, 'confirm')).not.toBe(first);
      await db.query(
        `UPDATE community_feedback_contact SET expires_at = now() - interval '1 second'`,
      );
      await tick();
      expect(
        await db.query('SELECT 1 FROM community_feedback_contact'),
      ).toEqual([]);
      await http()
        .post(`${root}/status`)
        .send({ receiptId: data.receiptId })
        .expect(200, receipt.body);
    });

    it('rejects invalid fields and oversized requests, safely publishes literal text, and rate-limits duplicate requests', async () => {
      const data = {
        ...input(),
        title: '@someone #14',
        details: 'A **literal** report\r\n /assign @all\n<secret-fixture>',
      };
      await http()
        .post(root)
        .send({
          ...data,
          project: 'untrusted',
          assignee_id: 1,
          email: 'private@example.test',
        })
        .expect(400);
      await http()
        .post(root)
        .send({ ...data, details: 'x'.repeat(4001) })
        .expect(400);
      await http()
        .post(root)
        .send({ ...data, details: 'x'.repeat(30_000) })
        .expect(413);
      await http()
        .post(`${root}/status`)
        .send({ receiptId: 'not-a-uuid' })
        .expect(400);
      expect(upstream).not.toHaveBeenCalled();
      const responses = await Promise.all([
        http().post(root).send(data),
        http().post(root).send(data),
      ]);
      for (const response of responses) {
        expect(response.status).toBe(200);
        expect((response.body as { state: string }).state).toMatch(
          /^(confirmed|checking)$/,
        );
        expect(response.headers['cache-control']).toBe('no-store');
        expect(response.text).not.toContain('secret-fixture');
      }
      expect(issues).toHaveLength(1);
      const raw = upstream.mock.calls[0][1].body;
      if (typeof raw !== 'string') throw new Error('Expected JSON body');
      expect(raw).toContain('＠someone ＃14');
      expect(raw).toContain('／assign ＠all');
      expect(raw).not.toContain(data.receiptId);
      expect(Object.keys(JSON.parse(raw) as Record<string, unknown>)).toEqual([
        'title',
        'description',
        'confidential',
      ]);
      const stored: unknown = await db.query(
        'SELECT * FROM community_feedback_receipt',
      );
      expect(JSON.stringify(stored)).not.toContain('secret-fixture');
      await http()
        .post(`${root}/status`)
        .send({ receiptId: data.receiptId })
        .expect(200, { state: 'confirmed', iid: 20, url: publicUrl(20) });
      await http()
        .post(root)
        .send({ ...data, title: 'A different submission' })
        .expect(409);
      await http().post(root).send(data).expect(200);
      await http().post(root).send(data).expect(200);
      await http()
        .post(root)
        .set('X-Forwarded-For', '192.0.2.4')
        .send(data)
        .expect(429);
      expect(upstream).toHaveBeenCalledTimes(1);
    });

    it('permits retry after definite rejection, reconciles a late issue without resending and moves reopened reports back to Open', async () => {
      const bug = input();
      const feature = input('feature');
      mode = 'reject';
      await http().post(root).send(bug).expect(200, { state: 'retryable' });
      mode = 'accept';
      await http()
        .post(root)
        .send(bug)
        .expect(200, { state: 'confirmed', iid: 20, url: publicUrl(20) });
      mode = 'timeout';
      await http().post(root).send(feature).expect(200, { state: 'checking' });
      await http().post(root).send(feature).expect(200, { state: 'checking' });
      expect(issues).toHaveLength(2);
      await db.query(
        "UPDATE community_feedback_receipt SET last_checked_at = statement_timestamp() - interval '1 minute'",
      );
      await http()
        .post(`${root}/status`)
        .send({ receiptId: feature.receiptId })
        .expect(200, { state: 'confirmed', iid: 21, url: publicUrl(21) });
      expect(
        upstream.mock.calls.filter(([, options]) => options.method === 'POST'),
      ).toHaveLength(3);
      issues[0].state = 'closed';
      const metrics = await http().get(`${root}/metrics`).expect(200);
      expect(metrics.body).toMatchObject({
        state: 'available',
        counts: { total: 2, open: 1, closed: 1, bug: 1, feature: 1 },
      });
      const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000);
      try {
        issues[0].state = 'opened';
        const reopened = await http().get(`${root}/metrics`).expect(200);
        expect(reopened.body).toMatchObject({
          state: 'available',
          counts: { total: 2, open: 2, closed: 0, bug: 1, feature: 1 },
        });
        clock.mockReturnValue(Date.now() + 61_000);
        mode = 'unavailable';
        const stale = await http().get(`${root}/metrics`).expect(200);
        expect(stale.body).toEqual({ ...reopened.body, state: 'stale' });
      } finally {
        clock.mockRestore();
      }
    });
  },
);
