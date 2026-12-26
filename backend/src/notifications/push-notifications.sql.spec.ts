import { ConfigService } from '@nestjs/config';
import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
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
import { PushNotifications1798100769000 } from '../migrations/1798100769000-PushNotifications';
import { AdderNotifications } from './adder-notifications';
import { deliverVote } from './deliver-vote.fixture';
import { NotificationPreferences } from './notification-preferences';
import { NotificationSubscriptions } from './notification-subscriptions';
import { decryptPush, pushBrowser } from './push-browser.fixture';
import { CHAT_MAX_ATTEMPTS } from './shared/notification-lock';
import { MAX_DEVICES } from './shared/push-links';
import { deviceId } from './shared/web-push';
import { noticeRecipient } from './voting-center-notice.contract';
import { VotingCenterNotices } from './voting-center-notices';

const url = process.env.ADDER_TEST_DATABASE_URL;
const schema = `test_push_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const settings = {
  ADDER_NETWORK_MAGIC: '2',
  NOTIFICATION_SITE_ORIGIN: 'https://preview.1694.io',
  NOTIFICATION_VAPID_PRIVATE_KEY: Buffer.alloc(32, 7).toString('base64url'),
};
const runtimeConfig = { isEnabled: vi.fn(() => true) };
const build = (values: object) =>
  new AdderNotifications(db, new ConfigService({ ...values }), runtimeConfig, {
    rollback: async () => {},
  });

const service = build(settings);
const unconfigured = build({ ADDER_NETWORK_MAGIC: '2' });
const config = new ConfigService({ ...settings });
const preferences = new NotificationPreferences(db);
const subscriptions = new NotificationSubscriptions(db);
const owner = { role: 'delegator', credential: 'stake1' } as const;
const other = { role: 'drep', credential: 'stake1' } as const;
const drep = DRep.new_key_hash(
  Ed25519KeyHash.from_hex('c'.repeat(56)),
).to_bech32(true);
const vote = {
  type: 'input.governance',
  timestamp: '2026-07-17T21:40:00Z',
  context: {
    transactionHash: 'a'.repeat(64),
    slotNumber: 10,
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
        govActionIndex: 0,
        vote: 'Yes',
      },
    ],
  },
};

/** A push service that gives every message the same answer. */
function pushService(status = 201) {
  const sends: { endpoint: string; body: Buffer }[] = [];
  vi.stubGlobal('fetch', async (input: string | URL, init: RequestInit) => {
    sends.push({
      endpoint: String(input),
      body: Buffer.from(init.body as Uint8Array),
    });
    return new Response(null, { status });
  });
  return sends;
}
const read = (browser: ReturnType<typeof pushBrowser>, body: Buffer) =>
  JSON.parse(decryptPush(browser, body)) as { title: string; body: string };

async function connect(
  who: typeof owner | typeof other = owner,
  browser = pushBrowser(),
) {
  pushService();
  service['chatTests'].clear();
  await service.push.connect(who, browser.subscription);
  return { ...browser, id: deviceId(browser.subscription.endpoint) };
}
type Job = { id: string; subscription_id: string; message: string };
const jobs = (): Promise<Job[]> =>
  db.query('SELECT * FROM notification_push_job ORDER BY id');
const links = (): Promise<{ recipient: string; sealed: string }[]> =>
  db.query('SELECT * FROM notification_push_link');
const noteHidden = (decisionId: string, settings = config) =>
  new VotingCenterNotices(db, settings).accept({
    kind: 'NoteHidden',
    noteId: '1',
    decisionId,
    at: new Date(),
    author: owner,
    action: {
      id: `${'d'.repeat(64)}#0`,
      title: 'An action',
      type: 'treasury-withdrawal',
      expiry: 600,
    },
  });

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
      new PushNotifications1798100769000(),
    ])
      await migration.up(runner);
  } finally {
    await runner.release();
  }
});
beforeEach(async () => {
  runtimeConfig.isEnabled.mockReset().mockReturnValue(true);
  service['chatTests'].clear();
  if (db.isInitialized)
    await db.query(
      'TRUNCATE notification, notification_recipient, notification_subscription, notification_preference, notification_adder_delivery, notification_adder_vote, notification_push_link, notification_push_job CASCADE',
    );
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

describe.skipIf(!url)('Web push channel (real PostgreSQL)', () => {
  it('connects a browser once its push service accepts a real message', async () => {
    const browser = pushBrowser();
    const sends = pushService();
    expect(await service.push.status(owner)).toMatchObject({
      enabled: true,
      connected: false,
      devices: [],
      publicKey: expect.stringMatching(/^B[\w-]{86}$/),
    });
    await service.push.connect(owner, browser.subscription, 'ja');
    expect(sends.map(({ endpoint }) => endpoint)).toEqual([
      browser.subscription.endpoint,
    ]);
    expect(read(browser, sends[0].body).body).toContain(
      '1694の通知が接続されました',
    );
    expect(await service.push.status(owner)).toMatchObject({
      connected: true,
      devices: [deviceId(browser.subscription.endpoint)],
    });
  });

  it('stores no readable push address or key', async () => {
    const { subscription } = await connect();
    const stored = JSON.stringify(await links());
    for (const secret of [
      subscription.endpoint,
      subscription.keys.auth,
      subscription.keys.p256dh,
    ])
      expect(stored).not.toContain(secret);
  });

  it.each([
    [410, 422],
    [403, 422],
    [429, 502],
    [503, 502],
  ])(
    'stores nothing when the push service answers %i',
    async (from, status) => {
      pushService(from);
      await expect(
        service.push.connect(owner, pushBrowser().subscription),
      ).rejects.toMatchObject({ status });
      expect(await links()).toEqual([]);
    },
  );

  it('sends each notice to every browser, and to each once', async () => {
    const first = await connect();
    const second = await connect();
    await subscriptions.add(owner, drep);
    await deliverVote(service, db, config, 'one', vote);
    await deliverVote(service, db, config, 'one', vote);
    await noteHidden('note-1');
    await noteHidden('note-1');
    const owed = await jobs();
    for (const { id } of [first, second])
      expect(owed.filter((job) => job.subscription_id === id)).toHaveLength(2);
    expect(owed).toHaveLength(4);
    for (const { message } of owed)
      expect(Object.keys(JSON.parse(message) as object).sort()).toEqual([
        'body',
        'title',
        'url',
      ]);
  });

  it('disconnects one browser and cancels only its unsent messages', async () => {
    const first = await connect();
    const second = await connect();
    await noteHidden('note-1');
    await service.push.disconnect(owner, first.id);
    expect((await jobs()).map((job) => job.subscription_id)).toEqual([
      second.id,
    ]);
    expect(await service.push.status(owner)).toMatchObject({
      connected: true,
      devices: [second.id],
    });
    await service.push.unlink(owner);
    expect(await jobs()).toEqual([]);
    expect(await links()).toEqual([]);
  });

  it('keeps the roles of one browser apart', async () => {
    const browser = await connect();
    await connect(other, browser);
    await service.push.disconnect(owner, browser.id);
    expect((await links()).map(({ recipient }) => recipient)).toEqual([
      noticeRecipient(other),
    ]);
  });

  it('cancels unsent messages of an event that is switched off', async () => {
    await connect();
    await noteHidden('note-1');
    await subscriptions.add(owner, drep);
    await deliverVote(service, db, config, 'one', vote);
    await preferences.set(owner, 'note-hidden', 'push', false);
    expect(await jobs()).toHaveLength(1);
    await noteHidden('note-2');
    expect(await jobs()).toHaveLength(1);
  });

  it('offers every event for push', async () => {
    for (const role of ['drep', 'delegator'] as const)
      for (const row of await preferences.list({ ...owner, role }))
        expect(row.channels.push).toBe(true);
  });

  it('tests only a browser this person connected, and not too often', async () => {
    const browser = await connect();
    const sends = pushService();
    expect(await service.push.test(owner, browser.id)).toEqual({
      delivered: true,
    });
    expect(sends).toHaveLength(1);
    await expect(service.push.test(owner, browser.id)).rejects.toMatchObject({
      status: 429,
    });
    await expect(service.push.test(other, browser.id)).rejects.toMatchObject({
      status: 409,
    });
    expect(sends).toHaveLength(1);
  });

  it('forgets a browser whose subscription expired', async () => {
    const browser = await connect();
    await connect(other, browser);
    await noteHidden('note-1');
    pushService(410);
    expect(await service.push.test(owner, browser.id)).toEqual({
      delivered: false,
    });
    expect(await links()).toEqual([]);
    expect(await jobs()).toEqual([]);
  });

  it('retries the messages that were given up', async () => {
    await connect();
    await noteHidden('note-1');
    await db.query('UPDATE notification_push_job SET attempts = $1', [
      CHAT_MAX_ATTEMPTS,
    ]);
    expect(await service.push.status(owner)).toMatchObject({ failed: 1 });
    expect(await service.push.retry(owner)).toEqual({ retried: 1 });
    expect(await service.push.status(owner)).toMatchObject({
      failed: 0,
      pending: 1,
    });
  });

  it('sends the messages that were given up again when a browser reconnects', async () => {
    const browser = await connect();
    await noteHidden('note-1');
    await db.query('UPDATE notification_push_job SET attempts = $1', [
      CHAT_MAX_ATTEMPTS,
    ]);
    await connect(owner, browser);
    expect(await service.push.status(owner)).toMatchObject({
      failed: 0,
      pending: 1,
    });
  });

  it('keeps the newest browsers when there are too many', async () => {
    const connected: string[] = [];
    for (let i = 0; i <= MAX_DEVICES; i++) connected.push((await connect()).id);
    expect(await service.push.status(owner)).toMatchObject({
      devices: connected.slice(1),
    });
  });

  it('is off, and queues nothing, without a key', async () => {
    await connect();
    expect(await unconfigured.push.status(owner)).toMatchObject({
      enabled: false,
      publicKey: null,
    });
    await expect(
      unconfigured.push.connect(owner, pushBrowser().subscription),
    ).rejects.toMatchObject({ status: 503 });
    await noteHidden('note-1', new ConfigService({}));
    expect(await jobs()).toEqual([]);
  });

  it('still disconnects while the channel is switched off', async () => {
    const browser = await connect();
    runtimeConfig.isEnabled.mockReturnValue(false);
    await service.push.disconnect(owner, browser.id);
    expect(await links()).toEqual([]);
  });
});
