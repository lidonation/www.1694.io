import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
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
import { EntityMessages1796424300000 } from '../../../backend/src/migrations/1796424300000-EntityMessages';
import { CommunityFeedback1797001000000 } from '../../../backend/src/migrations/1797001000000-CommunityFeedback';
import { CommunityFeedbackContacts1797001001000 } from '../../../backend/src/migrations/1797001001000-CommunityFeedbackContacts';
import { FeedbackVisibility1797200001000 } from '../../../backend/src/migrations/1797200001000-FeedbackVisibility';
import { approvalVersion } from './entity-message-copy';
import { MAX_DELIVERY_ATTEMPTS } from './entity-message-delivery';
import {
  EntityMailWorker,
  FeedbackExpiryWorker,
  FeedbackMailWorker,
} from './mail.workers';
import { MailRefused, sendEntityMail } from './shared/entity-mail-transport';
import { mailTokenDigest } from './shared/feedback-mail';

vi.mock('./shared/entity-mail-transport', async (load) => ({
  ...(await load<typeof import('./shared/entity-mail-transport')>()),
  sendEntityMail: vi.fn(),
}));

const url = process.env.BUDGET_TEST_DATABASE_URL;
const schema = `mail_${randomUUID().replaceAll('-', '')}`;
const project = 'voltaire/www.1694.io';
const page = 'https://preview.example.test/en/feedback/updates';
const approved = {
  CARDANO_NETWORK: 'preview',
  CLAIM_MAIL_SMTP_HOST: 'sandbox.smtp.mailtrap.io',
  CLAIM_MAIL_SMTP_PORT: '2525',
  CLAIM_MAIL_SMTP_USER: 'test-only',
  CLAIM_MAIL_SMTP_PASSWORD: 'test-only',
  CLAIM_MAIL_FROM_ADDRESS: 'hello@1694.io',
  ENTITY_MAIL_LAYOUT_APPROVED: 'v1',
  ENTITY_MAIL_TEXT_APPROVED: `en:claim_approved:${approvalVersion('en', 'claim_approved')}`,
  COMMUNITY_FEEDBACK_MAIL_TEXT_APPROVED: 'feedback-en-v2',
  COMMUNITY_FEEDBACK_MAIL_SECRET: 'private-test-signing-key-only-456789',
  COMMUNITY_FEEDBACK_MAIL_WEBHOOK_SECRET:
    'private-test-webhook-key-only-456789',
  COMMUNITY_FEEDBACK_MAIL_PAGE_URL: page,
  COMMUNITY_FEEDBACK_GITLAB_PROJECT: project,
};

describe.skipIf(!url)('mail sent by the queue', () => {
  const admin = new DataSource({ type: 'postgres', url });
  const db = new DataSource({
    type: 'postgres',
    url,
    extra: { options: `-c search_path=${schema}` },
  });
  const mail = vi.mocked(sendEntityMail);
  const off = new Set<string>();
  const logged: unknown[] = [];
  const switches = { isEnabled: (id: string) => !off.has(id) };
  const entity = (config = {}) =>
    new EntityMailWorker(
      db,
      new ConfigService({ ...approved, ...config }),
      switches,
    );
  const feedback = (config = {}) =>
    new FeedbackMailWorker(
      db,
      new ConfigService({ ...approved, ...config }),
      switches,
    );
  const expiry = () => new FeedbackExpiryWorker(db);
  /** What the dashboard would show for a run. */
  const failure = async (run: Promise<unknown>) => {
    const error = await run.then(
      () => null,
      (reason: Error) => reason,
    );
    expect(error).toBeInstanceOf(Error);
    expect(JSON.stringify([error, error.stack])).not.toContain('@example.test');
    return error.message;
  };
  const recipients = () => mail.mock.calls.map(([, { to }]) => to).sort();

  async function decide(
    to: string,
    row: {
      key?: string;
      kind?: string;
      attempts?: number;
      values?: object;
    } = {},
  ) {
    await db.query(
      `INSERT INTO entity_messages (template_key, template_values, recipient_kind, recipient_reference, recipient_email, locale, attempts)
       VALUES ($1, $2, $3, 'r', $4, 'en', $5)`,
      [
        row.key ?? 'claim_approved',
        row.values ?? { date: '2026-12-23' },
        row.kind ?? 'claim',
        to,
        row.attempts ?? 0,
      ],
    );
  }
  let iid = 0;
  async function report(
    email: string,
    contact: { verified?: boolean; attempts?: number } = {},
  ) {
    const id = randomUUID();
    await db.query(
      `INSERT INTO community_feedback_receipt (project, id, kind, fingerprint, state, iid) VALUES ($1, $2, 'bug', 'f', 'confirmed', $3)`,
      [project, id, ++iid],
    );
    await db.query(
      `INSERT INTO community_feedback_contact (project, id, email, resend_hash, stop_hash, queued, verified_at, attempts)
       VALUES ($1, $2, $3, 'resend', $4, $5, $6, $7)`,
      [
        project,
        id,
        email,
        `stop-${id}`,
        !contact.verified,
        contact.verified ? new Date() : null,
        contact.attempts ?? 0,
      ],
    );
    return { id, iid };
  }
  const closed = (id: string, action = 'close') =>
    db.query(
      `INSERT INTO community_feedback_delivery (project, id, occurred_at, action) VALUES ($1, $2, now(), $3)`,
      [project, id, action],
    );
  const age = (minutes: number) =>
    db.query(
      `UPDATE community_feedback_quota SET window_start = now() - $1 * interval '1 minute'`,
      [minutes],
    );

  beforeAll(async () => {
    await admin.initialize();
    await admin.query(`CREATE SCHEMA ${schema}`);
    await db.initialize();
    // The entity message migration also adds a column to these two.
    await db.query(
      'CREATE TABLE entity_claims (id uuid); CREATE TABLE entity_disputes (id uuid)',
    );
    const runner = db.createQueryRunner();
    await new EntityMessages1796424300000().up(runner);
    await new CommunityFeedback1797001000000().up(runner);
    await new CommunityFeedbackContacts1797001001000().up(runner);
    await new FeedbackVisibility1797200001000().up(runner);
    await runner.release();
    for (const level of ['log', 'warn', 'error', 'debug'] as const)
      vi.spyOn(Logger.prototype, level).mockImplementation((...args) => {
        logged.push(args);
      });
  });
  beforeEach(async () => {
    off.clear();
    logged.length = 0;
    mail.mockReset();
    await db.query(
      'TRUNCATE entity_messages, community_feedback_receipt, community_feedback_quota CASCADE',
    );
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    if (db.isInitialized) await db.destroy();
    if (admin.isInitialized) {
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.destroy();
    }
  });

  describe('entity messages', () => {
    it('sends each message once with two pods running at the same time', async () => {
      const all = Array.from({ length: 6 }, (_, i) => `m${i}@example.test`);
      for (const to of all) await decide(to);
      mail.mockImplementation(
        () => new Promise((done) => setTimeout(done, 20)),
      );
      const runs = await Promise.all([entity().process(), entity().process()]);
      expect(recipients()).toEqual(all);
      expect(JSON.stringify([runs, logged])).not.toContain('@example.test');
      expect(await entity().process()).toEqual({ skipped: 'nothing-due' });
    });

    it('never sends to a dispute, and reports mail waiting for its text to be approved', async () => {
      await decide('dispute@example.test', { kind: 'dispute' });
      await decide('held@example.test', { key: 'someone_asked' });
      await decide('ok@example.test');
      expect(await entity().process()).toEqual({
        sent: 1,
        retrying: 0,
        parked: 0,
        unreachable: 0,
        held: 1,
      });
      expect(recipients()).toEqual(['ok@example.test']);
      expect(await entity().process()).toMatchObject({ sent: 0, held: 1 });
    });

    it.each([
      ['switched-off', {}, ['entity-mail']],
      ['layout-not-approved', { ENTITY_MAIL_LAYOUT_APPROVED: '' }],
      ['text-not-approved', { ENTITY_MAIL_TEXT_APPROVED: 'en:claim_approved' }],
      [
        'sender-not-approved',
        { CLAIM_MAIL_FROM_ADDRESS: '1694@postmaster.2lovelaces.io' },
      ],
      ['not-configured', { CLAIM_MAIL_SMTP_PASSWORD: '' }],
    ])(
      'holds everything back and succeeds: %s',
      async (reason, config, paused = []) => {
        await decide('held@example.test');
        paused.forEach((id) => off.add(id));
        expect(await entity(config).process()).toEqual({ skipped: reason });
        expect(mail).not.toHaveBeenCalled();
        expect(await db.query('SELECT attempts FROM entity_messages')).toEqual([
          { attempts: 0 },
        ]);
      },
    );

    it('tries the whole batch, then fails, when the mail server cannot be reached', async () => {
      for (const n of [1, 2, 3]) await decide(`m${n}@example.test`);
      mail.mockRejectedValueOnce(new Error('connect m1@example.test'));
      expect(await failure(entity().process())).toBe(
        'Entity mail: 1 could not reach the mail server, 0 given up on, 2 sent',
      );
      // The failed one waits for its next attempt; nothing is sent again meanwhile.
      expect(await entity().process()).toEqual({ skipped: 'nothing-due' });
      expect(mail).toHaveBeenCalledTimes(3);
      expect(new Set(recipients()).size).toBe(3);
    });

    it('fails only when a refused message has no attempt left', async () => {
      mail.mockRejectedValue(new MailRefused());
      await decide('early@example.test');
      expect(await entity().process()).toMatchObject({
        retrying: 1,
        parked: 0,
      });
      await decide('last@example.test', {
        attempts: MAX_DELIVERY_ATTEMPTS - 1,
      });
      await decide('broken@example.test', { values: {} });
      expect(await failure(entity().process())).toContain('2 given up on');
      await db.query('UPDATE entity_messages SET next_attempt_at = now()');
      await entity().process();
      expect(
        recipients().filter((to) => to === 'last@example.test'),
      ).toHaveLength(1);
    });
  });

  describe('community feedback mail', () => {
    const token = (call: number, action: string) =>
      new URLSearchParams(
        /** The link's fragment. */
        mail.mock.calls[call][1].text
          .split('\n')
          .find((line) => line.startsWith(`${page}#action=${action}&`))
          .split('#')[1],
      ).get('token');

    it('sends confirmations and status updates once with two pods', async () => {
      await report('new@example.test');
      const { id, iid } = await report('known@example.test', {
        verified: true,
      });
      await closed(id);
      mail.mockImplementation(
        () => new Promise((done) => setTimeout(done, 20)),
      );
      const runs = await Promise.all([
        feedback().process(),
        feedback().process(),
      ]);
      expect(recipients()).toEqual(['known@example.test', 'new@example.test']);
      expect(JSON.stringify([runs, logged])).not.toContain('@example.test');
      const update = mail.mock.calls.findIndex(
        ([, { to }]) => to === 'known@example.test',
      );
      expect(mail.mock.calls[update][1].text).toContain(`number ${iid} was`);
      expect(token(update, 'stop')).toMatch(/^[a-f0-9]{64}$/);
      const [{ hash }]: { hash: string }[] = await db.query(
        `SELECT verify_hash AS hash FROM community_feedback_contact WHERE email = 'new@example.test'`,
      );
      expect(mailTokenDigest(token(1 - update, 'confirm'))).toBe(hash);
      expect(await feedback().process()).toEqual({ skipped: 'nothing-due' });
    });

    it('writes to one address at most every 20 minutes, whatever its case', async () => {
      await report('one@example.test');
      expect(await feedback().process()).toMatchObject({ sent: 1 });
      await report('ONE@example.test');
      expect(await feedback().process()).toMatchObject({ sent: 0, limited: 1 });
      await age(21);
      await db.query('UPDATE community_feedback_contact SET queued = true');
      await feedback().process();
      expect(mail).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['switched-off', {}, ['feedback-mail']],
      ['switched-off', {}, ['feedback-intake']],
      ['text-not-approved', { COMMUNITY_FEEDBACK_MAIL_TEXT_APPROVED: 'v1' }],
      ['not-configured', { COMMUNITY_FEEDBACK_MAIL_SECRET: 'short' }],
      ['not-configured', { COMMUNITY_FEEDBACK_MAIL_WEBHOOK_SECRET: '' }],
      ['not-configured', { COMMUNITY_FEEDBACK_GITLAB_PROJECT: '' }],
      ['not-configured', { COMMUNITY_FEEDBACK_MAIL_PAGE_URL: 'http://a.test' }],
      ['not-configured', { CLAIM_MAIL_SMTP_USER: '' }],
    ])(
      'holds everything back, succeeds and still expires contacts: %s %j %j',
      async (reason, config, paused = []) => {
        await report('gone@example.test');
        await db.query(
          'UPDATE community_feedback_contact SET expires_at = now()',
        );
        const { id } = await report('held@example.test');
        paused.forEach((name) => off.add(name));
        expect(await feedback(config).process()).toEqual({ skipped: reason });
        expect(await expiry().process()).toEqual({ contacts: 1, quotas: 0 });
        expect(mail).not.toHaveBeenCalled();
        expect(
          await db.query('SELECT id, attempts FROM community_feedback_contact'),
        ).toEqual([{ id, attempts: 0 }]);
      },
    );

    it('tries the whole batch, then fails, and never sends an unreachable one again', async () => {
      for (const n of [1, 2]) {
        const { id } = await report(`update${n}@example.test`, {
          verified: true,
        });
        await closed(id);
      }
      await report('confirm@example.test');
      mail.mockRejectedValueOnce(new Error('connect update@example.test'));
      expect(await failure(feedback().process())).toBe(
        'Feedback mail: 1 could not reach the mail server, 0 given up on, 2 sent',
      );
      expect(await feedback().process()).toEqual({ skipped: 'nothing-due' });
      expect(mail).toHaveBeenCalledTimes(3);
    });

    it('waits for the rest of the batch when one message hits a database error', async () => {
      for (const n of [1, 2, 3]) await report(`m${n}@example.test`);
      let finished = 0;
      mail.mockImplementation(async () => {
        await new Promise((done) => setTimeout(done, 20));
        finished++;
      });
      const transaction = vi
        .spyOn(db, 'transaction')
        .mockRejectedValueOnce(
          Object.assign(new Error('m1@example.test'), { code: '40001' }),
        );
      expect(await failure(feedback().process())).toBe(
        'Feedback mail: database error 40001',
      );
      expect(finished).toBe(2);
      transaction.mockRestore();
    });

    it('leaves database connections for other jobs while a slow server holds a full batch', async () => {
      for (let n = 0; n < 10; n++) {
        const { id } = await report(`slow${n}@example.test`, {
          verified: true,
        });
        await closed(id);
      }
      let release: () => void;
      const answered = new Promise<void>((done) => (release = done));
      mail.mockImplementation(() => answered);
      const run = feedback().process();
      await vi.waitFor(() => expect(mail).toHaveBeenCalled());
      const other = await Promise.race([
        db.query('SELECT 1 AS ok'),
        new Promise((done) => setTimeout(done, 1000, 'no connection')),
      ]);
      release();
      expect(await run).toMatchObject({ sent: 10 });
      expect(other).toEqual([{ ok: 1 }]);
    });

    it('fails when a refused message used its last attempt', async () => {
      mail.mockRejectedValue(new MailRefused());
      await report('first@example.test');
      expect(await feedback().process()).toMatchObject({ refused: 1 });
      await report('fourth@example.test', { attempts: 3 });
      expect(await failure(feedback().process())).toContain('1 given up on');
      const { id } = await report('update@example.test', { verified: true });
      await closed(id);
      expect(await failure(feedback().process())).toContain('1 given up on');
    });

    it('stops at the switch, even for a message already claimed', async () => {
      const { id } = await report('update@example.test', { verified: true });
      await closed(id);
      await report('new@example.test');
      let checks = 0;
      const worker = new FeedbackMailWorker(db, new ConfigService(approved), {
        // On for the settings and the first step, off by the time the mail would go out.
        isEnabled: () => ++checks <= 4,
      });
      expect(await worker.process()).toMatchObject({ sent: 0, dropped: 1 });
      expect(mail).not.toHaveBeenCalled();
      expect(
        await db.query(
          `SELECT queued FROM community_feedback_contact WHERE email = 'new@example.test'`,
        ),
      ).toEqual([{ queued: true }]);
    });

    it('expires only contacts and quota rows past their date, with their updates', async () => {
      const { id } = await report('old@example.test', { verified: true });
      await closed(id);
      await db.query(
        `UPDATE community_feedback_contact SET expires_at = now() - interval '1 second'`,
      );
      await report('current@example.test');
      await db.query(
        `INSERT INTO community_feedback_quota VALUES
          ('feedback-mail:old', now() - interval '3 hours', 1),
          ('feedback-mail:new', now(), 1),
          ('writes:old', now() - interval '3 hours', 1)`,
      );
      expect(await expiry().process()).toEqual({ contacts: 1, quotas: 1 });
      expect(
        await db.query('SELECT email FROM community_feedback_contact'),
      ).toEqual([{ email: 'current@example.test' }]);
      expect(
        await db.query('SELECT 1 FROM community_feedback_delivery'),
      ).toEqual([]);
      expect(await expiry().process()).toEqual({ contacts: 0, quotas: 0 });
    });
  });

  it('fails every job when the database cannot be reached, without quoting a row', async () => {
    const refused = Object.assign(new Error('private@example.test'), {
      code: 'ECONNREFUSED',
    });
    const down = {
      query: () => Promise.reject(refused),
      transaction: () => Promise.reject(refused),
    } as unknown as DataSource;
    const config = new ConfigService(approved);
    for (const [worker, label] of [
      [new EntityMailWorker(down, config, switches), 'Entity mail'],
      [new FeedbackMailWorker(down, config, switches), 'Feedback mail'],
      [new FeedbackExpiryWorker(down), 'Feedback contact clean-up'],
    ] as const)
      expect(await failure(worker.process())).toBe(
        `${label}: database error ECONNREFUSED`,
      );
  });
});
