import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  chatTestDatabase,
  DATABASE_TIMEOUT_MS,
} from '../../test/chat-database';
import {
  MailRefused,
  sendEntityMail,
} from '../mail/shared/entity-mail-transport';
import { EmailWorker } from './chat.workers';
import { DIGEST_ITEMS } from './email-digest';
import { unsubscribeToken } from './shared/email';
import { EmailLinks } from './shared/email-links';
import { CHAT_MAX_ATTEMPTS } from './shared/notification-lock';

vi.mock('../mail/shared/entity-mail-transport', async (load) => ({
  ...(await load<typeof import('../mail/shared/entity-mail-transport')>()),
  sendEntityMail: vi.fn(),
}));

const { url, db, create, drop } = chatTestDatabase();
const secret = 'unit-test-email-signing-key-0123456789';
const settings = {
  CARDANO_NETWORK: 'preview',
  CLAIM_MAIL_SMTP_HOST: 'sandbox.smtp.mailtrap.io',
  CLAIM_MAIL_SMTP_PORT: '2525',
  CLAIM_MAIL_SMTP_USER: 'test-only',
  CLAIM_MAIL_SMTP_PASSWORD: 'test-only',
  NOTIFICATION_SITE_ORIGIN: 'https://preview.1694.io',
  NOTIFICATION_API_ORIGIN: 'https://preview-api.1694.io',
  NOTIFICATION_EMAIL_SECRET: secret,
};
const runtimeConfig = { isEnabled: vi.fn(() => true) };
const mail = vi.mocked(sendEntityMail);
const pod = (env: object = settings) =>
  new EmailWorker(db, new ConfigService({ ...env }), runtimeConfig);
const links = new EmailLinks(db, () => secret);
const recipient = 'voting-center:drep:d1';
const address = 'ada@example.test';
const unsubscribeId = '0f8a1c2e-3b4d-4e5f-8a9b-0c1d2e3f4a5b';
const logged: string[] = [];
const sent = () => mail.mock.calls.map(([, message]) => message);
const counts = { sent: 1, retrying: 0, parked: 0, unreachable: 0, returned: 0 };

async function link(to = address, who = recipient, id = unsubscribeId) {
  await db.query(
    'INSERT INTO notification_email_link (recipient, address, unsubscribe_id) VALUES ($1, $2, $3)',
    [who, to, id],
  );
}
/** Queues a notice; `age` is a PostgreSQL interval. */
async function owe(
  key: string,
  { age = '0', to = address, who = recipient } = {},
) {
  await db.query(
    `INSERT INTO notification_email_job (recipient, address, message, notice_key, event, created_at)
    VALUES ($1, $2, $3, $4, 'new-action', now() - $5::interval)`,
    [who, to, `Title ${key}\n\nBody ${key}`, key, age],
  );
}
const rows = (): Promise<
  { notice_key: string; attempts: number; sent_at: Date | null }[]
> =>
  db.query(
    'SELECT notice_key, attempts, sent_at FROM notification_email_job ORDER BY id',
  );
const unsent = async () => (await rows()).filter((row) => !row.sent_at);
const due = () =>
  db.query('UPDATE notification_email_job SET next_attempt_at = now()');

beforeAll(create, DATABASE_TIMEOUT_MS);
beforeEach(async () => {
  logged.length = 0;
  runtimeConfig.isEnabled.mockReset().mockReturnValue(true);
  mail.mockReset().mockResolvedValue(undefined);
  for (const level of ['warn', 'error'] as const)
    vi.spyOn(Logger.prototype, level).mockImplementation((line: string) => {
      logged.push(line);
    });
  if (db.isInitialized)
    await db.query(
      'TRUNCATE notification_email_link, notification_email_job, notification_recipient, notification_chat_pause, notification_preference CASCADE',
    );
});
afterAll(drop, DATABASE_TIMEOUT_MS);

describe.skipIf(!url)('Email worker (real PostgreSQL)', () => {
  describe('one message per notice', () => {
    it('sends a queued message once with two pods running, with its way out', async () => {
      await link();
      await owe('a');
      const pods = [pod(), pod()];
      const results = await Promise.all(pods.map((p) => p.process()));
      results.push(...(await Promise.all(pods.map((p) => p.process()))));
      expect(results).toContainEqual(counts);
      const [{ id }] = await db.query<{ id: string }[]>(
        'SELECT id FROM notification_email_job',
      );
      const token = unsubscribeToken(secret, unsubscribeId);
      expect(sent()).toEqual([
        {
          to: address,
          subject: 'Title a',
          text: expect.stringMatching(/^Body a\n\n-- \n/),
          messageId: `<notification-${id}@1694.io>`,
          headers: {
            'List-Unsubscribe': `<https://preview-api.1694.io/notification-email/unsubscribe/${token}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
            'Auto-Submitted': 'auto-generated',
          },
        },
      ]);
      expect(sent()[0].text).toContain(
        `https://preview.1694.io/en/notifications/email#action=stop&token=${token}`,
      );
      expect(await unsent()).toEqual([]);
    });

    it('writes in the language the recipient chose, with plain links to the site', async () => {
      await link();
      await owe('a');
      await db.query(
        `INSERT INTO notification_recipient (recipient, role, credential, locale)
        VALUES ($1, 'drep', 'd1', 'de')`,
        [recipient],
      );
      await db.query('UPDATE notification_email_job SET content = $1::jsonb', [
        JSON.stringify({
          kind: 'followedVote',
          values: { drep: 'A*da', vote: 'Yes', title: 'Budget', titled: 'yes' },
          links: { open: '/dreps/ada' },
        }),
      ]);
      await pod().process();
      const [{ subject, text }] = sent();
      expect(subject).toMatch(/^Ein DRep, dem du folgst/);
      expect(text).toContain('A*da');
      expect(text).toContain('https://preview.1694.io/dreps/ada');
      expect(text).toContain('Abmelden: https://preview.1694.io/de/');
    });

    it('tries an unreachable server again with the same message ID, quoting no address', async () => {
      await link();
      await owe('a');
      mail.mockRejectedValueOnce(new Error(`timeout ${address}`));
      const error = await pod()
        .process()
        .then(
          () => {
            throw new Error('The job did not fail');
          },
          (error: Error) => error,
        );
      expect(error.message).toContain('1 could not reach the provider');
      expect(`${error.message}${error.stack}${logged.join()}`).not.toContain(
        address,
      );
      await due();
      expect(await pod().process()).toEqual(counts);
      expect(sent()[1].messageId).toBe(sent()[0].messageId);
    });

    it('parks a message refused on the last attempt until its owner retries it', async () => {
      await link();
      await owe('a');
      await db.query('UPDATE notification_email_job SET attempts = $1', [
        CHAT_MAX_ATTEMPTS - 1,
      ]);
      mail.mockRejectedValueOnce(new MailRefused());
      await expect(pod().process()).rejects.toThrow('1 used the last attempt');
      await due();
      expect(await pod().process()).toEqual({ skipped: 'nothing-due' });
      expect(await links.status(recipient)).toMatchObject({
        pending: 0,
        failed: 1,
      });
      await links.retry(recipient);
      expect(await pod().process()).toEqual(counts);
    });

    it('sends nothing once the address is unlinked', async () => {
      await link();
      await owe('a');
      await owe('b', { to: 'old@example.test' });
      await links.unlink(recipient);
      expect(await pod().process()).toEqual({ skipped: 'nothing-due' });
      expect(await rows()).toEqual([]);
      expect(mail).not.toHaveBeenCalled();
    });

    it('says why it sent nothing', async () => {
      await link();
      expect(await pod().process()).toEqual({ skipped: 'nothing-due' });
      await owe('a');
      for (const key of [
        'NOTIFICATION_EMAIL_SECRET',
        'NOTIFICATION_API_ORIGIN',
        'CLAIM_MAIL_SMTP_PASSWORD',
      ])
        expect(await pod({ ...settings, [key]: '' }).process()).toEqual({
          skipped: 'not-configured',
        });
      runtimeConfig.isEnabled.mockReturnValue(false);
      expect(await pod().process()).toEqual({ skipped: 'switched-off' });
      expect(mail).not.toHaveBeenCalled();
    });
  });

  describe('daily summary', () => {
    it('holds messages until the day turns, then sends them as one', async () => {
      await link();
      await links.setDaily(recipient, true);
      await owe('a', { age: '2 days' });
      await owe('b', { age: '1 day' });
      await owe('today');
      // Queued at this very moment, so never before the last 09:00 UTC.
      expect(await links.status(recipient)).toMatchObject({ pending: 3 });
      expect(await pod().process()).toEqual(counts);
      expect(sent()).toHaveLength(1);
      const [{ subject, text }] = sent();
      expect(subject).toBe('2 updates from 1694.io');
      expect(text).toMatch(
        /^Title a\n\nBody a\n\n\* \* \*\n\nTitle b\n\nBody b\n\n-- \n/,
      );
      expect(await pod().process()).toEqual({ skipped: 'nothing-due' });
      expect((await unsent()).map((row) => row.notice_key)).toEqual(['today']);
      expect(await links.status(recipient)).toMatchObject({
        pending: 1,
        failed: 0,
      });
    });

    it('turns the day at 09:00 UTC', async () => {
      await link();
      await links.setDaily(recipient, true);
      await owe('before');
      await owe('after');
      const boundary = `(date_trunc('day', now() AT TIME ZONE 'UTC' - interval '9 hours')
        + interval '9 hours') AT TIME ZONE 'UTC'`;
      await db.query(`UPDATE notification_email_job SET created_at = ${boundary}
        - CASE notice_key WHEN 'before' THEN interval '1 millisecond' ELSE interval '0' END`);
      await pod().process();
      expect(sent()[0].text).toMatch(/^Title before/);
      expect(sent()[0].text).not.toContain('after');
    });

    it('keeps one summary through a failure, and leaves out what was cancelled meanwhile', async () => {
      await link();
      await links.setDaily(recipient, true);
      await owe('a', { age: '2 days' });
      await owe('b', { age: '2 days' });
      mail.mockRejectedValueOnce(new Error('down'));
      await expect(pod().process()).rejects.toThrow('could not reach');
      expect(await links.status(recipient)).toMatchObject({ pending: 2 });
      await db.query(
        "DELETE FROM notification_email_job WHERE notice_key = 'a'",
      );
      await due();
      expect(await pod().process()).toEqual(counts);
      expect(sent()[1]).toMatchObject({
        subject: '1 update from 1694.io',
        messageId: sent()[0].messageId,
      });
      expect(sent()[1].text).not.toContain('Title a');
    });

    it('sends no empty summary', async () => {
      await link();
      await links.setDaily(recipient, true);
      await owe('a', { age: '2 days' });
      mail.mockRejectedValueOnce(new Error('down'));
      await expect(pod().process()).rejects.toThrow('could not reach');
      await db.query(
        "DELETE FROM notification_email_job WHERE notice_key = 'a'",
      );
      await due();
      expect(await pod().process()).toEqual({ skipped: 'nothing-due' });
      expect(await rows()).toEqual([]);
      expect(mail).toHaveBeenCalledTimes(1);
    });

    it('counts a parked summary as the messages in it, and retries it whole', async () => {
      await link();
      await links.setDaily(recipient, true);
      await owe('a', { age: '2 days' });
      await owe('b', { age: '2 days' });
      mail.mockRejectedValueOnce(new MailRefused());
      await pod().process();
      await db.query(
        "UPDATE notification_email_job SET attempts = $1 WHERE event = 'digest'",
        [CHAT_MAX_ATTEMPTS],
      );
      expect(await links.status(recipient)).toMatchObject({
        pending: 0,
        failed: 2,
      });
      expect(await links.retry(recipient)).toEqual({ retried: 1 });
      await pod().process();
      expect(sent()[1].subject).toBe('2 updates from 1694.io');
    });

    it('sends what was waiting in a last summary when the person goes back to single messages', async () => {
      await link();
      await links.setDaily(recipient, true);
      await owe('a');
      await owe('b');
      expect(await pod().process()).toEqual({ skipped: 'nothing-due' });
      await links.setDaily(recipient, false);
      await owe('c');
      await pod().process();
      await pod().process();
      expect(
        sent()
          .map(({ subject }) => subject)
          .sort(),
      ).toEqual(['2 updates from 1694.io', 'Title c']);
    });

    it('cuts a long summary and says how many more there are', async () => {
      await link();
      await links.setDaily(recipient, true);
      for (let i = 0; i < DIGEST_ITEMS + 2; i++)
        await owe(`n${i}`, { age: '2 days' });
      await pod().process();
      expect(sent()[0].subject).toBe(
        `${DIGEST_ITEMS + 2} updates from 1694.io`,
      );
      expect(sent()[0].text).toContain('2 more are in your inbox');
      expect(sent()[0].text).not.toContain(`Title n${DIGEST_ITEMS}\n`);
    });

    it('keeps two roles that share an address apart', async () => {
      const other = 'voting-center:delegator:stake1';
      await link();
      await link(address, other, unsubscribeId.replace(/^0/, '1'));
      for (const who of [recipient, other]) {
        await links.setDaily(who, true);
        await owe(`for ${who}`, { age: '2 days', who });
      }
      await pod().process();
      await pod().process();
      expect(sent()).toHaveLength(2);
      expect(
        new Set(sent().map(({ headers }) => headers['List-Unsubscribe'])).size,
      ).toBe(2);
    });

    it('drops a summary whose every notice the mailbox already got, without a failed send', async () => {
      const other = 'voting-center:delegator:stake1';
      await link();
      await link(address, other, unsubscribeId.replace(/^0/, '1'));
      for (const who of [recipient, other]) {
        await links.setDaily(who, true);
        await owe('same', { age: '2 days', who });
      }
      expect(await pod().process()).toEqual(counts);
      expect(await pod().process()).toEqual({ skipped: 'nothing-due' });
      await pod().process();
      expect(sent()).toHaveLength(1);
      expect(await unsent()).toEqual([]);
      expect(logged).toEqual([]);
    });

    it('does not make a role with single messages wait for the summary of another', async () => {
      const other = 'voting-center:delegator:stake1';
      await link();
      await link(address, other, unsubscribeId.replace(/^0/, '1'));
      await links.setDaily(recipient, true);
      await owe('same');
      await owe('same', { who: other });
      expect(await pod().process()).toEqual(counts);
      expect(sent()[0].subject).toBe('Title same');
      // The mailbox was told, so the summary leaves it out.
      expect(await pod().process()).toEqual({ skipped: 'nothing-due' });
      expect(await unsent()).toEqual([]);
    });

    it('does not repeat a followed vote that a delegator notice covers', async () => {
      await link();
      await links.setDaily(recipient, true);
      const [tx, drep, action] = ['t1', 'drep1', 'a1#0'];
      const vote = `b1:${tx}:${drep}:${action}`;
      await db.query(
        `INSERT INTO notification_adder_vote (id, block_hash, slot, drep, action_id, vote, block_at)
        VALUES ($1, 'b1', 1, $2, $3, 'Yes', now())`,
        [vote, drep, action],
      );
      await db.query(
        'INSERT INTO notification_subscription (recipient, drep) VALUES ($1, $2)',
        [recipient, drep],
      );
      await db.query(
        `INSERT INTO notification_email_job (recipient, address, message, event_id, created_at)
        VALUES ($1, $2, E'Followed\\n\\nvote', $3, now() - interval '2 days')`,
        [recipient, address, vote],
      );
      await owe(`drep-vote:${tx}:${action}`, { age: '2 days' });
      await pod().process();
      expect(sent()[0].subject).toBe('1 update from 1694.io');
      expect(sent()[0].text).not.toContain('Followed');
    });
  });
});
