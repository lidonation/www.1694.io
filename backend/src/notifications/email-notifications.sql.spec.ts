import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { createHash, createHmac, randomUUID } from 'node:crypto';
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
import { GovernanceSessionService } from '../auth/governance-session.service';
import { configureSessionSecurity } from '../auth/session-cookie';
import { configureInteractionBodies } from '../interactions/interaction-bodies';
import {
  MailRefused,
  sendEntityMail,
} from '../mail/shared/entity-mail-transport';
import { VotingCenterNotices1796426000000 } from '../migrations/1796426000000-VotingCenterNotices';
import { NotificationSubscriptions1797001006000 } from '../migrations/1797001006000-NotificationSubscriptions';
import { AdderNotifications1797001007000 } from '../migrations/1797001007000-AdderNotifications';
import { NotificationPreferences1797001015000 } from '../migrations/1797001015000-NotificationPreferences';
import { DiscordNotifications1797001016754 } from '../migrations/1797001016754-DiscordNotifications';
import { GovernanceActionNotices1797001101000 } from '../migrations/1797001101000-GovernanceActionNotices';
import { DelegatedDrepVoteNotices1797001104000 } from '../migrations/1797001104000-DelegatedDrepVoteNotices';
import { FollowedVoteLabels1797001105000 } from '../migrations/1797001105000-FollowedVoteLabels';
import { SignalNotifications1797001107000 } from '../migrations/1797001107000-SignalNotifications';
import { NotificationLanguage1797100001000 } from '../migrations/1797100001000-NotificationLanguage';
import { EmailNotifications1798092000000 } from '../migrations/1798092000000-EmailNotifications';
import { AdderNotifications } from './adder-notifications';
import { chatChannelController } from './adder-notifications.controller';
import { deliverVote } from './deliver-vote.fixture';
import { EmailNotificationsController } from './email-notifications.controller';
import { NotificationPreferences } from './notification-preferences';
import { NotificationSubscriptions } from './notification-subscriptions';
import {
  CHAT_MAX_ATTEMPTS,
  NOTIFICATION_LOCK,
} from './shared/notification-lock';

vi.mock('../mail/shared/entity-mail-transport', async (load) => ({
  ...(await load<typeof import('../mail/shared/entity-mail-transport')>()),
  sendEntityMail: vi.fn(),
}));

const url = process.env.ADDER_TEST_DATABASE_URL;
const schema = `test_email_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const webhookSecret = 'mailtrap-webhook-signing-key-for-tests';
const settings: Record<string, string> = {
  ADDER_NETWORK_MAGIC: '2',
  CARDANO_NETWORK: 'preview',
  CLAIM_MAIL_SMTP_HOST: 'sandbox.smtp.mailtrap.io',
  CLAIM_MAIL_SMTP_PORT: '2525',
  CLAIM_MAIL_SMTP_USER: 'test-only',
  CLAIM_MAIL_SMTP_PASSWORD: 'test-only',
  NOTIFICATION_SITE_ORIGIN: 'https://preview.1694.io',
  NOTIFICATION_API_ORIGIN: 'https://preview-api.1694.io',
  NOTIFICATION_EMAIL_SECRET: 'unit-test-email-signing-key-0123456789',
  NOTIFICATION_EMAIL_WEBHOOK_SECRET: webhookSecret,
};
const runtimeConfig = { isEnabled: vi.fn(() => true) };
const build = (env: object) =>
  new AdderNotifications(db, new ConfigService({ ...env }), runtimeConfig, {
    rollback: async () => {},
  });
const service = build(settings);
const { email } = service;
const adapter = service.adapter('email');
const subscriptions = new NotificationSubscriptions(db);
const preferences = new NotificationPreferences(db);
const owner = { role: 'delegator', credential: 'stake1' } as const;
const other = { role: 'drep', credential: 'stake1' } as const;
const address = 'ada@example.test';
const origin = 'https://1694.io';
const mail = vi.mocked(sendEntityMail);
let session: typeof owner | typeof other = owner;
let app: INestApplication;
let server: Server;

const drep = DRep.new_key_hash(
  Ed25519KeyHash.from_hex('c'.repeat(56)),
).to_bech32(true);
const vote = (slot = 10, index = 0) => ({
  type: 'input.governance',
  timestamp: '2026-07-17T21:40:00Z',
  context: {
    transactionHash: 'a'.repeat(64),
    slotNumber: slot,
    networkMagic: 2,
  },
  payload: {
    blockHash: 'b'.repeat(64),
    votingProcedures: [
      {
        voterType: 'DRep',
        voterHash: 'c'.repeat(56),
        voterId: drep,
        govActionTxId: 'd'.repeat(64),
        govActionIndex: index,
        vote: 'Yes',
      },
    ],
  },
});
const ingest = (id: string, input: unknown, env = settings) =>
  deliverVote(build(env), db, new ConfigService({ ...env }), id, input);

const sent = () => mail.mock.calls.map(([, message]) => message);
const lastSent = () => sent().at(-1);
const tokenIn = (action: 'confirm' | 'stop') =>
  new RegExp(`#action=${action}&token=([0-9a-f.-]+)`).exec(lastSent().text)[1];
/** Lets another confirmation go out without waiting a minute. */
const minutePasses = () =>
  db.query(
    "UPDATE notification_email_confirmation SET sent_at = sent_at - interval '2 minutes'",
  );
async function connect(who: typeof owner | typeof other = owner, to = address) {
  await adapter.beginLink(who, undefined, to);
  expect(await email.confirm(tokenIn('confirm'))).toEqual({ confirmed: true });
  await minutePasses();
}
const jobs = (): Promise<{ address: string }[]> =>
  db.query('SELECT * FROM notification_email_job ORDER BY id');
const post = (path: string, body: object = {}) =>
  request(server).post(path).set('Origin', origin).send(body);
const report = (events: object[], secret = webhookSecret) => {
  // Not what JSON.stringify would write, so only the exact bytes match the signature.
  const body = `{ "events":  ${JSON.stringify(events)} }`;
  return request(server)
    .post('/notification-email/events')
    .set('Content-Type', 'application/json')
    .set(
      'Mailtrap-Signature',
      createHmac('sha256', secret).update(body).digest('hex'),
    )
    .send(body);
};

beforeAll(async () => {
  if (!url) return;
  await db.initialize();
  await db.query(`CREATE SCHEMA ${schema}`);
  await db.query(`CREATE TABLE notification (id serial PRIMARY KEY, recipient text,
    title text NOT NULL, message text NOT NULL, type text NOT NULL DEFAULT 'info',
    "createdAt" timestamp NOT NULL DEFAULT now(), "isRead" boolean NOT NULL DEFAULT false,
    "isArchived" boolean NOT NULL DEFAULT false, "deletedAt" timestamp)`);
  const runner = db.createQueryRunner();
  try {
    for (const migration of [
      new VotingCenterNotices1796426000000(),
      new NotificationSubscriptions1797001006000(),
      new AdderNotifications1797001007000(),
      new DelegatedDrepVoteNotices1797001104000(),
      new FollowedVoteLabels1797001105000(),
      new NotificationPreferences1797001015000(),
      new DiscordNotifications1797001016754(),
      new GovernanceActionNotices1797001101000(),
      new SignalNotifications1797001107000(),
      new NotificationLanguage1797100001000(),
      new EmailNotifications1798092000000(),
    ])
      await migration.up(runner);
  } finally {
    await runner.release();
  }
  const module = await Test.createTestingModule({
    controllers: [
      EmailNotificationsController,
      chatChannelController('email'),
      chatChannelController('signal'),
    ],
    providers: [
      { provide: AdderNotifications, useValue: service },
      {
        provide: GovernanceSessionService,
        useValue: { requireNotificationOwner: async () => session },
      },
    ],
  }).compile();
  app = module.createNestApplication({ bodyParser: false });
  configureSessionSecurity(app, origin);
  configureInteractionBodies(app);
  await app.init();
  server = app.getHttpServer() as Server;
});
beforeEach(async () => {
  session = owner;
  runtimeConfig.isEnabled.mockReset().mockReturnValue(true);
  mail.mockReset().mockResolvedValue(undefined);
  service['chatTests'].clear();
  if (db.isInitialized)
    await db.query(
      `TRUNCATE notification, notification_recipient, notification_subscription, notification_preference,
      notification_adder_delivery, notification_adder_vote, notification_email_link, notification_email_job,
      notification_email_confirmation, notification_email_block CASCADE`,
    );
});
afterAll(async () => {
  await app?.close();
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

describe.skipIf(!url)('Email channel (real PostgreSQL)', () => {
  describe('double opt-in', () => {
    it('mails a link and connects nothing until it is confirmed, once', async () => {
      await post('/voting-center/email/link', {
        ...owner,
        locale: 'de',
        address: '  Ada@Example.TEST ',
      }).expect(201, { address, expiresInSeconds: 86400 });
      expect(lastSent()).toMatchObject({
        to: address,
        subject: expect.stringContaining('Bestätige'),
        text: expect.stringContaining(
          'https://preview.1694.io/de/notifications/email#action=confirm&token=',
        ),
      });
      expect(await adapter.status(owner)).toMatchObject({
        enabled: true,
        connected: false,
        consentPending: true,
        address: null,
        pendingAddress: address,
      });
      await subscriptions.add(owner, drep);
      await ingest('delivery-1', vote());
      expect(await jobs()).toEqual([]);

      const token = tokenIn('confirm');
      const confirm = () => post('/notification-email/confirm', { token });
      await confirm().expect(200, { confirmed: true });
      await confirm().expect(200, { confirmed: false });
      expect(await adapter.status(owner)).toMatchObject({
        connected: true,
        consentPending: false,
        address,
        pendingAddress: null,
      });
    });

    it('answers a link nobody was sent without waiting for the notification lock', async () => {
      const runner = db.createQueryRunner();
      await runner.startTransaction();
      try {
        await runner.query(NOTIFICATION_LOCK);
        await post('/notification-email/confirm', { token: 'f'.repeat(64) })
          .timeout(2000)
          .expect(200, { confirmed: false });
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
    });

    it('stores no token or signing key, only a hash', async () => {
      await adapter.beginLink(owner, undefined, address);
      const token = tokenIn('confirm');
      const [row] = await db.query<{ token_hash: string }[]>(
        'SELECT * FROM notification_email_link',
      );
      expect(row.token_hash).toBe(
        createHash('sha256').update(token).digest('hex'),
      );
      const stop = tokenIn('stop');
      await email.confirm(token);
      const stored = JSON.stringify([
        await db.query('SELECT * FROM notification_email_link'),
        await db.query('SELECT * FROM notification_email_confirmation'),
      ]);
      expect(stored).not.toContain(token);
      expect(stored).not.toContain(stop.split('.')[1]);
    });

    it('refuses an expired and a replaced link', async () => {
      await adapter.beginLink(owner, undefined, address);
      const first = tokenIn('confirm');
      await minutePasses();
      await adapter.beginLink(owner, undefined, address);
      expect(await email.confirm(first)).toEqual({ confirmed: false });
      await db.query(
        "UPDATE notification_email_link SET expires_at = now() - interval '1 second'",
      );
      expect(await email.confirm(tokenIn('confirm'))).toEqual({
        confirmed: false,
      });
      expect(await adapter.status(owner)).toMatchObject({
        connected: false,
        consentPending: false,
        pendingAddress: null,
      });
    });

    it('keeps the old address until a new one is confirmed, then drops its unsent mail', async () => {
      await connect();
      await subscriptions.add(owner, drep);
      await ingest('delivery-1', vote());
      await adapter.beginLink(owner, undefined, 'new@example.test');
      expect(await adapter.status(owner)).toMatchObject({
        connected: true,
        consentPending: true,
        address,
        pending: 1,
      });
      await email.confirm(tokenIn('confirm'));
      expect(await jobs()).toEqual([]);
      expect(await adapter.status(owner)).toMatchObject({
        address: 'new@example.test',
      });
    });

    it.each([undefined, '', 'nobody', 'a@b', 'a@example.test\nBcc: x@y.test'])(
      'refuses the address %j',
      async (input) => {
        await expect(
          adapter.beginLink(owner, undefined, input),
        ).rejects.toMatchObject({ status: 400 });
        expect(mail).not.toHaveBeenCalled();
      },
    );

    it('takes an address on no other channel', async () => {
      await post('/voting-center/signal/link', { ...owner, address }).expect(
        400,
      );
    });

    it('limits confirmations by person, by address and for the whole site', async () => {
      const begin = (credential: string, to: string) =>
        adapter.beginLink({ role: 'delegator', credential }, undefined, to);
      await begin('stake1', address);
      await expect(begin('stake1', 'b@example.test')).rejects.toMatchObject({
        status: 429,
      });
      await expect(begin('stake2', address)).rejects.toMatchObject({
        status: 429,
      });
      for (let i = 0; i < 4; i++) {
        await minutePasses();
        await begin('stake1', address);
      }
      await minutePasses();
      await expect(begin('stake1', 'b@example.test')).rejects.toMatchObject({
        status: 429,
      });
      await expect(begin('stake2', address)).rejects.toMatchObject({
        status: 429,
      });
      await db.query(`INSERT INTO notification_email_confirmation (recipient, address_hash)
        SELECT 'r' || i, 'a' || i FROM generate_series(1, 100) i`);
      await expect(begin('stake3', 'c@example.test')).rejects.toMatchObject({
        status: 429,
      });
      expect(mail).toHaveBeenCalledTimes(5);
    });

    it.each([
      ['cannot be reached', new Error('down'), 502],
      ['refuses the address', new MailRefused(), 422],
    ])(
      'forgets the attempt when the mail server %s',
      async (_case, error, status) => {
        mail.mockRejectedValueOnce(error);
        await expect(
          adapter.beginLink(owner, undefined, address),
        ).rejects.toMatchObject({ status });
        expect(await db.query('SELECT 1 FROM notification_email_link')).toEqual(
          [],
        );
        // It counts towards no limit either.
        await adapter.beginLink(owner, undefined, address);
      },
    );
  });

  describe('unsubscribing', () => {
    it('puts a one-click link in every message that needs no session, cookie or origin', async () => {
      await adapter.beginLink(owner, undefined, address);
      await email.confirm(tokenIn('confirm'));
      await adapter.test(owner);
      expect(sent()).toHaveLength(2);
      for (const { headers, text } of sent()) {
        expect(headers['List-Unsubscribe-Post']).toBe(
          'List-Unsubscribe=One-Click',
        );
        expect(headers['List-Unsubscribe']).toMatch(
          /^<https:\/\/preview-api\.1694\.io\/notification-email\/unsubscribe\/[0-9a-f.-]+>$/,
        );
        expect(text).toContain('/en/notifications/email#action=stop&token=');
      }
      await subscriptions.add(owner, drep);
      await ingest('delivery-1', vote());
      expect(await jobs()).toHaveLength(1);
      const { pathname } = new URL(
        lastSent().headers['List-Unsubscribe'].slice(1, -1),
      );
      // A scanner that only opens the link changes nothing.
      await request(server).get(pathname).expect(404);
      expect(await jobs()).toHaveLength(1);
      const oneClick = () =>
        request(server)
          .post(pathname)
          .type('form')
          .send('List-Unsubscribe=One-Click');
      await oneClick().expect(200, { unsubscribed: true });
      expect(await jobs()).toEqual([]);
      expect(await adapter.status(owner)).toMatchObject({ connected: false });
      await oneClick().expect(200);
    });

    it('works from the page, and while notifications are switched off', async () => {
      await connect();
      await adapter.test(owner);
      runtimeConfig.isEnabled.mockReturnValue(false);
      await post('/notification-email/unsubscribe', {
        token: tokenIn('stop'),
      }).expect(200, { unsubscribed: true });
      expect(await db.query('SELECT 1 FROM notification_email_link')).toEqual(
        [],
      );
    });

    it('drops only the unconfirmed address when sent from its confirmation', async () => {
      await connect();
      await adapter.beginLink(owner, undefined, 'stranger@example.test');
      const confirm = tokenIn('confirm');
      await email.unsubscribe(tokenIn('stop'));
      expect(await email.confirm(confirm)).toEqual({ confirmed: false });
      expect(await adapter.status(owner)).toMatchObject({
        connected: true,
        address,
        pendingAddress: null,
      });
    });

    it('still stops mail from an old message after the same address is connected again', async () => {
      await connect();
      await adapter.test(owner);
      const old = tokenIn('stop');
      await adapter.unlink(owner);
      await connect();
      expect(await email.unsubscribe(old)).toEqual({ unsubscribed: true });
      expect(await adapter.status(owner)).toMatchObject({ connected: false });
    });

    it('stops every role that mails the address, and no other address', async () => {
      const stranger = { role: 'drep', credential: 'drep9' } as const;
      await connect();
      await connect(other);
      await adapter.beginLink(stranger, undefined, 'eve@example.test');
      await email.confirm(tokenIn('confirm'));
      await subscriptions.add(owner, drep);
      await subscriptions.add(other, drep);
      await ingest('delivery-1', vote());
      expect(await jobs()).toHaveLength(2);
      await adapter.test(owner);
      await email.unsubscribe(tokenIn('stop'));
      for (const who of [owner, other])
        expect(await adapter.status(who)).toMatchObject({ connected: false });
      expect(await jobs()).toEqual([]);
      expect(await adapter.status(stranger)).toMatchObject({ connected: true });
    });

    it('takes no token it did not sign', async () => {
      await connect();
      const [{ id }] = await db.query<{ id: string }[]>(
        'SELECT unsubscribe_id AS id FROM notification_email_link',
      );
      for (const token of [id, `${id}.${'0'.repeat(64)}`, 'x'])
        expect(await email.unsubscribe(token)).toEqual({ unsubscribed: false });
      expect(await adapter.status(owner)).toMatchObject({ connected: true });
    });
  });

  describe('bounces and complaints', () => {
    it.each([
      ['bounce', 'bounced'],
      ['spam', 'complained'],
      ['unsubscribe', 'complained'],
    ])('disconnects and blocks the address on %s', async (event, disabled) => {
      await connect();
      await connect(other);
      await subscriptions.add(owner, drep);
      await ingest('delivery-1', vote());
      await report([{ event, email: 'Ada@example.test' }]).expect(200);
      expect(await jobs()).toEqual([]);
      for (const who of [owner, other])
        expect(await adapter.status(who)).toMatchObject({
          connected: false,
          address: null,
          disabled,
        });
      await expect(
        adapter.beginLink(owner, undefined, address),
      ).rejects.toMatchObject({ status: 422 });
      const kept = await db.query('SELECT * FROM notification_email_block');
      expect(JSON.stringify(kept)).not.toContain(address);
      // Another address clears the warning.
      await connect(owner, 'new@example.test');
      expect(await adapter.status(owner)).toMatchObject({
        connected: true,
        disabled: null,
      });
    });

    it('leaves the confirmed address alone when a pending one bounces', async () => {
      await connect();
      await adapter.beginLink(owner, undefined, 'typo@example.test');
      await report([{ event: 'bounce', email: 'typo@example.test' }]).expect(
        200,
      );
      expect(await adapter.status(owner)).toMatchObject({
        connected: true,
        address,
        pendingAddress: null,
        disabled: null,
      });
    });

    it('ignores temporary failures, other events and addresses that are not ours', async () => {
      await connect();
      await report([
        { event: 'soft bounce', email: address },
        { event: 'delivery', email: address },
        { event: 'bounce', email: 'someone-else@example.test' },
      ]).expect(200);
      expect(await adapter.status(owner)).toMatchObject({ connected: true });
      expect(await db.query('SELECT 1 FROM notification_email_block')).toEqual(
        [],
      );
    });

    it.each([
      [
        'a confirmation its reader unsubscribed from',
        async () => {
          await adapter.beginLink(owner, undefined, address);
          await email.unsubscribe(tokenIn('stop'));
        },
      ],
      [
        'the last message before the owner disconnected',
        async () => {
          await connect();
          await subscriptions.add(owner, drep);
          await ingest('delivery-1', vote());
          await db.query('UPDATE notification_email_job SET sent_at = now()');
          await adapter.unlink(owner);
          await db.query('DELETE FROM notification_email_confirmation');
        },
      ],
    ])('blocks an address that complains about %s', async (_case, mailed) => {
      await mailed();
      await report([{ event: 'spam', email: address }]).expect(200);
      await minutePasses();
      await expect(
        adapter.beginLink(other, undefined, address),
      ).rejects.toMatchObject({ status: 422 });
    });

    it('takes only reports Mailtrap signed', async () => {
      await connect();
      const events = [{ event: 'bounce', email: address }];
      await report(events, 'another-key').expect(401);
      await post('/notification-email/events', { events }).expect(401);
      expect(await adapter.status(owner)).toMatchObject({ connected: true });
    });
  });

  describe('delivery settings', () => {
    it('queues what the person allows, and cancels it when an event or the link goes', async () => {
      await connect();
      await subscriptions.add(owner, drep);
      await ingest('delivery-1', vote(10));
      expect(await jobs()).toEqual([expect.objectContaining({ address })]);
      await preferences.set(owner, 'followed-drep-vote', 'email', false);
      expect(await jobs()).toEqual([]);
      await ingest('delivery-2', vote(11, 1));
      expect(await jobs()).toEqual([]);
      await preferences.set(owner, 'followed-drep-vote', 'email', true);
      await ingest('delivery-3', vote(12, 2));
      expect(await jobs()).toHaveLength(1);
      await adapter.unlink(owner);
      expect(await jobs()).toEqual([]);
    });

    it('offers email for every event', async () => {
      for (const who of [owner, other])
        for (const { channels } of await preferences.list(who))
          expect(channels.email).toBe(true);
    });

    it('shows parked mail as failed and lets the owner retry it', async () => {
      await connect();
      await subscriptions.add(owner, drep);
      await ingest('delivery-1', vote());
      await db.query('UPDATE notification_email_job SET attempts = $1', [
        CHAT_MAX_ATTEMPTS,
      ]);
      expect(await adapter.status(owner)).toMatchObject({
        pending: 0,
        failed: 1,
      });
      expect(await adapter.retry(owner)).toEqual({ retried: 1 });
      expect(await adapter.status(owner)).toMatchObject({
        pending: 1,
        failed: 0,
      });
    });

    it('sends a test only to a connected address, and throttles it', async () => {
      await expect(adapter.test(owner)).rejects.toMatchObject({ status: 409 });
      await connect();
      expect(await adapter.test(owner)).toEqual({ delivered: true });
      expect(lastSent()).toMatchObject({
        to: address,
        subject: 'Test from 1694.io',
        text: expect.stringContaining('notifications are connected'),
      });
      await expect(adapter.test(owner)).rejects.toMatchObject({ status: 429 });
    });

    it('saves the daily summary for the signed-in role, once email is connected', async () => {
      const daily = (value: boolean, who: object = owner) =>
        post('/notification-email/daily', { ...who, daily: value });
      await daily(true).expect(409);
      await connect();
      await daily(true, other).expect(409);
      expect(await adapter.status(owner)).toMatchObject({ daily: false });
      await daily(true).expect(200, { daily: true });
      expect(await adapter.status(owner)).toMatchObject({ daily: true });
    });

    it.each([
      'NOTIFICATION_EMAIL_SECRET',
      'NOTIFICATION_EMAIL_WEBHOOK_SECRET',
      'NOTIFICATION_API_ORIGIN',
      'CLAIM_MAIL_SMTP_USER',
    ])('is off without %s', async (key) => {
      await connect();
      const partial = build({ ...settings, [key]: '' }).adapter('email');
      expect(await partial.status(owner)).toMatchObject({ enabled: false });
      await expect(
        partial.beginLink(owner, undefined, address),
      ).rejects.toMatchObject({ status: 503 });
    });

    it('queues nothing without a sender', async () => {
      await connect();
      await subscriptions.add(owner, drep);
      await ingest('delivery-1', vote(), {
        ...settings,
        NOTIFICATION_EMAIL_SECRET: '',
      });
      expect(await jobs()).toEqual([]);
    });
  });

  it('rolls its migration back and forward', async () => {
    const runner = db.createQueryRunner();
    const migration = new EmailNotifications1798092000000();
    try {
      await migration.down(runner);
      await migration.up(runner);
    } finally {
      await runner.release();
    }
  });
});
