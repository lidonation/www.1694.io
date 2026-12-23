import { ConfigService } from '@nestjs/config';
import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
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
import { NotificationSubscriptions1797001006000 } from '../migrations/1797001006000-NotificationSubscriptions';
import { AdderNotifications1797001007000 } from '../migrations/1797001007000-AdderNotifications';
import { DelegatedDrepVoteNotices1797001104000 } from '../migrations/1797001104000-DelegatedDrepVoteNotices';
import { FollowedVoteLabels1797001105000 } from '../migrations/1797001105000-FollowedVoteLabels';
import { NotificationPreferences1797001015000 } from '../migrations/1797001015000-NotificationPreferences';
import { DiscordNotifications1797001016754 } from '../migrations/1797001016754-DiscordNotifications';
import { SignalNotifications1797001107000 } from '../migrations/1797001107000-SignalNotifications';
import { NotificationLanguage1797100001000 } from '../migrations/1797100001000-NotificationLanguage';
import { GovernanceActionNotices1797001101000 } from '../migrations/1797001101000-GovernanceActionNotices';
import { VotingCenterNotices1796426000000 } from '../migrations/1796426000000-VotingCenterNotices';
import { AdderNotifications } from './adder-notifications';
import { deliverVote } from './deliver-vote.fixture';
import { NotificationPreferences } from './notification-preferences';
import { setNotificationLocale } from './notification-locale';
import { NotificationSubscriptions } from './notification-subscriptions';
import { CHAT_MAX_ATTEMPTS } from './notification-lock';

const url = process.env.ADDER_TEST_DATABASE_URL;
const schema = `test_discord_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const settings: Record<string, string> = {
  ADDER_NETWORK_MAGIC: '2',
  NOTIFICATION_DISCORD_CLIENT_ID: '123456789012345678',
  NOTIFICATION_DISCORD_CLIENT_SECRET: 'unit-test-client-secret',
  NOTIFICATION_DISCORD_BOT_TOKEN: 'unit-test-not-a-real-token',
  NOTIFICATION_DISCORD_REDIRECT_URI:
    'https://api.example.test/voting-center/discord/callback',
  NOTIFICATION_DISCORD_INVITE_URL: 'https://discord.gg/example',
};
const runtimeConfig = { isEnabled: vi.fn(() => true) };
const service = new AdderNotifications(
  db,
  new ConfigService(settings),
  runtimeConfig,
  { rollback: async () => {} },
);
const unconfigured = new AdderNotifications(
  db,
  new ConfigService({ ADDER_NETWORK_MAGIC: '2' }),
  runtimeConfig,
  { rollback: async () => {} },
);
const ingest = (id: string, input: unknown) =>
  deliverVote(service, db, new ConfigService(settings), id, input);
const ingestUnconfigured = (id: string, input: unknown) =>
  deliverVote(
    unconfigured,
    db,
    new ConfigService({ ADDER_NETWORK_MAGIC: '2' }),
    id,
    input,
  );
const subscriptions = new NotificationSubscriptions(db);
const preferences = new NotificationPreferences(db);
const owner = { role: 'delegator', credential: 'stake1' } as const;
const other = { role: 'drep', credential: 'stake1' } as const;
const user = '223456789012345678';
const drep = DRep.new_key_hash(
  Ed25519KeyHash.from_hex('c'.repeat(56)),
).to_bech32(true);
const event = (slot = 10, index = 0) => ({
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

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** A Discord API double: OAuth2 consent for `id`, then DM channel and message routes. */
function discordApi(id = user, { send = 200, bot = false } = {}) {
  const fetch = vi.fn((input: string | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith('/oauth2/token'))
      return Promise.resolve(
        json({ access_token: 'unit-access', scope: 'identify' }),
      );
    if (path.endsWith('/oauth2/token/revoke')) return Promise.resolve(json({}));
    if (path.endsWith('/users/@me')) return Promise.resolve(json({ id, bot }));
    if (path.endsWith('/users/@me/channels'))
      return Promise.resolve(json({ id: '323456789012345678' }, send));
    if (path.endsWith('/messages'))
      return Promise.resolve(json({ id: '1' }, send));
    throw new Error(`Unexpected ${init?.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const stateOf = async (who: typeof owner | typeof other) => {
  const link = await service.beginDiscordLink(who);
  return new URL(link.url).searchParams.get('state') ?? '';
};
const connect = async (who: typeof owner | typeof other = owner) =>
  service.completeDiscordLink(who, 'unitcode', await stateOf(who));
// The worker shares one database-wide advisory lock with other spec files running in
// parallel, so a tick can be skipped; retry until the send happened.
async function deliver(fetch: ReturnType<typeof discordApi>) {
  const before = fetch.mock.calls.length;
  for (let tick = 0; tick < 100 && fetch.mock.calls.length === before; tick++) {
    await service.deliverDiscord();
    if (fetch.mock.calls.length === before)
      await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
const jobs = (): Promise<
  { user_id: string; attempts: number; sent_at: Date | null }[]
> => db.query('SELECT * FROM notification_discord_job ORDER BY id');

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
    await new VotingCenterNotices1796426000000().up(runner);
    await new NotificationSubscriptions1797001006000().up(runner);
    await new AdderNotifications1797001007000().up(runner);
    await new DelegatedDrepVoteNotices1797001104000().up(runner);
    await new FollowedVoteLabels1797001105000().up(runner);
    await new NotificationPreferences1797001015000().up(runner);
    await new DiscordNotifications1797001016754().up(runner);
    await new GovernanceActionNotices1797001101000().up(runner);
    await new SignalNotifications1797001107000().up(runner);
    await new NotificationLanguage1797100001000().up(runner);
  } finally {
    await runner.release();
  }
});
beforeEach(async () => {
  runtimeConfig.isEnabled.mockReset().mockReturnValue(true);
  vi.unstubAllGlobals();
  if (db.isInitialized)
    await db.query(
      'TRUNCATE notification, notification_recipient, notification_subscription, notification_preference, notification_adder_delivery, notification_adder_vote, notification_discord_link, notification_discord_job CASCADE',
    );
});
afterAll(async () => {
  vi.unstubAllGlobals();
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

describe.skipIf(!url)('Discord delivery (real PostgreSQL)', () => {
  it('writes a queued message in the language chosen before it is sent', async () => {
    discordApi();
    await connect();
    await subscriptions.add(owner, drep);
    await ingest('delivery-1', event());
    await setNotificationLocale(db, owner, 'de');
    // The hold for a delegator notice about the same vote is covered in chat-delivery.
    await db.query(
      'UPDATE notification_adder_vote SET delegators_done_at = now()',
    );
    const fetch = discordApi();
    await deliver(fetch);
    const body = fetch.mock.calls
      .map(([, init]) => init?.body)
      .find((value) => typeof value === 'string' && value.includes('content'));
    expect(JSON.parse(body as string)).toMatchObject({
      content: expect.stringMatching(
        /^\*\*Ein DRep\\, dem du folgst\\, hat abgestimmt\*\*\n.+ hat mit Ja über /u,
      ),
    });
  });

  it('builds an identify-only consent URL and stores only a hash of its state', async () => {
    const link = await service.beginDiscordLink(owner);
    const consent = new URL(link.url);
    expect(consent.origin + consent.pathname).toBe(
      'https://discord.com/oauth2/authorize',
    );
    expect(Object.fromEntries(consent.searchParams)).toMatchObject({
      response_type: 'code',
      client_id: settings.NOTIFICATION_DISCORD_CLIENT_ID,
      scope: 'identify',
      redirect_uri: settings.NOTIFICATION_DISCORD_REDIRECT_URI,
    });
    expect(link).toMatchObject({
      expiresInSeconds: 600,
      invite: settings.NOTIFICATION_DISCORD_INVITE_URL,
    });
    const stored: { state_hash: string }[] = await db.query(
      'SELECT state_hash FROM notification_discord_link',
    );
    expect(stored[0].state_hash).not.toContain(
      consent.searchParams.get('state'),
    );
  });

  it('links only for the identity that issued the state, once, and keeps only the user ID', async () => {
    const fetch = discordApi();
    const state = await stateOf(owner);
    expect(await service.completeDiscordLink(other, 'unitcode', state)).toBe(
      false,
    );
    expect(fetch).not.toHaveBeenCalled();
    expect(await service.completeDiscordLink(owner, 'unitcode', state)).toBe(
      true,
    );
    expect(await service.completeDiscordLink(owner, 'unitcode', state)).toBe(
      false,
    );
    expect(await db.query('SELECT * FROM notification_discord_link')).toEqual([
      expect.objectContaining({
        user_id: user,
        state_hash: null,
        expires_at: null,
      }),
    ]);
    // The access token is revoked after reading the user ID.
    expect(
      fetch.mock.calls.map(([input]) => new URL(String(input)).pathname),
    ).toContain('/api/v10/oauth2/token/revoke');
    expect((await service.discordStatus(owner)).connected).toBe(true);
    expect((await service.discordStatus(other)).connected).toBe(false);
  });

  it('refuses an expired state, a malformed code and a bot account', async () => {
    discordApi(user, { bot: true });
    expect(await connect()).toBe(false);
    const state = await stateOf(owner);
    expect(await service.completeDiscordLink(owner, 'bad code!', state)).toBe(
      false,
    );
    discordApi();
    await db.query(
      "UPDATE notification_discord_link SET expires_at = now() - interval '1 second'",
    );
    expect(await service.completeDiscordLink(owner, 'unitcode', state)).toBe(
      false,
    );
    expect((await service.discordStatus(owner)).connected).toBe(false);
  });

  it('keeps the existing destination while waiting for fresh consent and rejects superseded exchanges', async () => {
    discordApi();
    await connect();
    const state = await stateOf(owner);
    expect(await service.discordStatus(owner)).toMatchObject({
      connected: true,
      consentPending: true,
    });
    let next = '';
    discordApi().mockImplementationOnce(async () => {
      next = await stateOf(owner);
      return json({ access_token: 'unit-access', scope: 'identify' });
    });
    expect(await service.completeDiscordLink(owner, 'unitcode', state)).toBe(
      false,
    );
    expect(await service.completeDiscordLink(owner, 'unitcode', next)).toBe(
      true,
    );
    expect(await service.discordStatus(owner)).toMatchObject({
      connected: true,
      consentPending: false,
    });
  });

  it('lets an unlink that lands during the code exchange win', async () => {
    const state = await stateOf(owner);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        const path = new URL(String(input)).pathname;
        if (path.endsWith('/oauth2/token')) {
          await service.unlinkDiscord(owner);
          return json({ access_token: 'unit-access', scope: 'identify' });
        }
        return path.endsWith('/users/@me') ? json({ id: user }) : json({});
      }),
    );
    expect(await service.completeDiscordLink(owner, 'unitcode', state)).toBe(
      false,
    );
    expect(await db.query('SELECT * FROM notification_discord_link')).toEqual(
      [],
    );
  });

  it('queues one DM per linked subscriber and sends it without mentions', async () => {
    discordApi();
    await connect();
    await subscriptions.add(owner, drep);
    await subscriptions.add(other, drep);
    await ingest('delivery-1', event());
    await ingest('delivery-2', event());
    expect(await jobs()).toEqual([
      expect.objectContaining({ user_id: user, sent_at: null }),
    ]);
    const fetch = discordApi();
    await deliver(fetch);
    const [channel, message] = fetch.mock.calls;
    expect(JSON.parse(channel[1]?.body as string)).toEqual({
      recipient_id: user,
    });
    expect(new URL(String(message[0])).pathname).toBe(
      '/api/v10/channels/323456789012345678/messages',
    );
    expect(JSON.parse(message[1]?.body as string)).toEqual({
      content: expect.stringContaining(`${drep} voted Yes`),
      allowed_mentions: { parse: [] },
    });
    expect(message[1]?.headers).toMatchObject({
      Authorization: `Bot ${settings.NOTIFICATION_DISCORD_BOT_TOKEN}`,
    });
    expect((await jobs())[0].sent_at).not.toBeNull();
  });

  it('backs off a refused DM, parks it, and lets the owner retry it', async () => {
    discordApi();
    await connect();
    await subscriptions.add(owner, drep);
    await ingest('delivery-1', event());
    await deliver(discordApi(user, { send: 403 }));
    expect(await jobs()).toEqual([
      expect.objectContaining({ attempts: 1, sent_at: null }),
    ]);
    await db.query(
      'UPDATE notification_discord_job SET attempts = $1, next_attempt_at = now()',
      [CHAT_MAX_ATTEMPTS],
    );
    expect(await service.discordStatus(owner)).toMatchObject({
      pending: 0,
      failed: 1,
    });
    expect(await service.retryDiscord(owner)).toEqual({ retried: 1 });
    await deliver(discordApi());
    expect((await jobs())[0].sent_at).not.toBeNull();
  });

  it('honours the Discord preference and cancels unsent jobs when it or the link goes', async () => {
    discordApi();
    await connect();
    await subscriptions.add(owner, drep);
    await ingest('delivery-1', event(10));
    expect(await jobs()).toHaveLength(1);
    await preferences.set(owner, 'followed-drep-vote', 'discord', false);
    expect(await jobs()).toEqual([]);
    await ingest('delivery-2', event(11, 1));
    expect(await jobs()).toEqual([]);
    expect(
      (await preferences.list(owner)).find(
        (row) => row.event === 'followed-drep-vote',
      )?.channels,
    ).toMatchObject({ discord: false, telegram: true, site: true });
    await preferences.set(owner, 'followed-drep-vote', 'discord', true);
    await ingest('delivery-3', event(12, 2));
    expect(await jobs()).toHaveLength(1);
    await service.unlinkDiscord(owner);
    expect(await jobs()).toEqual([]);
    expect((await service.discordStatus(owner)).connected).toBe(false);
  });

  it('stays off without a complete configuration', async () => {
    expect((await unconfigured.discordStatus(owner)).enabled).toBe(false);
    await expect(unconfigured.beginDiscordLink(owner)).rejects.toMatchObject({
      status: 503,
    });
    const fetch = discordApi();
    await unconfigured.deliverDiscord();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('queues no Discord job while Discord is unconfigured, even for an existing link', async () => {
    discordApi();
    await connect();
    await subscriptions.add(owner, drep);
    // The keys were removed after linking: nothing would ever send or park these jobs.
    await ingestUnconfigured('delivery-1', event());
    expect(await jobs()).toEqual([]);
  });

  it('reports the invite and an install link so people can pick a server', async () => {
    expect(await service.discordStatus(owner)).toMatchObject({
      enabled: true,
      connected: false,
      invite: settings.NOTIFICATION_DISCORD_INVITE_URL,
      install: `https://discord.com/oauth2/authorize?client_id=${settings.NOTIFICATION_DISCORD_CLIENT_ID}&scope=bot&permissions=0&integration_type=0`,
    });
    expect(await unconfigured.discordStatus(owner)).toMatchObject({
      enabled: false,
      invite: null,
      install: null,
    });
  });

  it('sends a test DM only to a linked identity, reports refusal and throttles repeats', async () => {
    await expect(service.testDiscord(owner)).rejects.toMatchObject({
      status: 409,
    });
    discordApi();
    await connect();
    const fetch = discordApi(user, { send: 403 });
    expect(await service.testDiscord(owner)).toEqual({ delivered: false });
    expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toEqual({
      recipient_id: user,
    });
    await expect(service.testDiscord(owner)).rejects.toMatchObject({
      status: 429,
    });
    discordApi();
    await connect(other);
    expect(await service.testDiscord(other)).toEqual({ delivered: true });
    // A test is never queued as a vote job.
    expect(await jobs()).toEqual([]);
  });
});
