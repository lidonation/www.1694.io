import { ConfigService } from '@nestjs/config';
import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { createHash, randomUUID } from 'node:crypto';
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
import { GovernanceActionNotices1797001101000 } from '../migrations/1797001101000-GovernanceActionNotices';
import { SignalNotifications1797001107000 } from '../migrations/1797001107000-SignalNotifications';
import { EmailNotifications1798092000000 } from '../migrations/1798092000000-EmailNotifications';
import { PushNotifications1798100769000 } from '../migrations/1798100769000-PushNotifications';
import { NotificationLanguage1797100001000 } from '../migrations/1797100001000-NotificationLanguage';
import { VotingCenterNotices1796426000000 } from '../migrations/1796426000000-VotingCenterNotices';
import { AdderNotifications } from './adder-notifications';
import { deliverVote } from './deliver-vote.fixture';
import { NotificationPreferences } from './notification-preferences';
import { NotificationSubscriptions } from './notification-subscriptions';
import { ChatLinks } from './shared/chat-links';
import { CHAT_MAX_ATTEMPTS } from './shared/notification-lock';

const url = process.env.ADDER_TEST_DATABASE_URL;
const schema = `test_signal_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const settings: Record<string, string> = {
  ADDER_NETWORK_MAGIC: '2',
  NOTIFICATION_SIGNAL_RPC_URL: 'http://signal-cli.test:8080',
  NOTIFICATION_SIGNAL_NUMBER: '+15550001694',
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
const aci = '0f8a1c2e-3b4d-4e5f-8a9b-0c1d2e3f4a5b';
const otherAci = '1f8a1c2e-3b4d-4e5f-8a9b-0c1d2e3f4a5b';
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

type Rpc = { method: string; params: Record<string, unknown> };
/** A signal-cli JSON-RPC double that answers `send`. */
function signalApi(
  send: object = { result: { results: [{ type: 'SUCCESS' }] } },
) {
  const calls: Rpc[] = [];
  vi.stubGlobal('fetch', (input: string | URL, init?: RequestInit) => {
    expect(String(input)).toBe('http://signal-cli.test:8080/api/v1/rpc');
    const request = JSON.parse(init?.body as string) as Rpc & { id: number };
    calls.push(request);
    return Promise.resolve(
      new Response(
        JSON.stringify({ jsonrpc: '2.0', id: request.id, ...send }),
        { headers: { 'Content-Type': 'application/json' } },
      ),
    );
  });
  return { sends: () => calls.filter((c) => c.method === 'send') };
}

/** The queue reads the reply that proves the account (#810); this stands in for it. */
const reply = (code: string, from = aci) =>
  new ChatLinks(db, 'signal').verify(
    createHash('sha256').update(code).digest('hex'),
    from,
  );
async function connect(who: typeof owner | typeof other = owner, from = aci) {
  const { code } = await service.beginSignalLink(who);
  await reply(code, from);
}
const jobs = (): Promise<
  {
    account_id: string;
    attempts: number;
    sent_at: Date | null;
    message: string;
  }[]
> => db.query('SELECT * FROM notification_signal_job ORDER BY id');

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
    await new EmailNotifications1798092000000().up(runner);
    await new PushNotifications1798100769000().up(runner);
    await new NotificationLanguage1797100001000().up(runner);
  } finally {
    await runner.release();
  }
});
beforeEach(async () => {
  runtimeConfig.isEnabled.mockReset().mockReturnValue(true);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  service['chatTests'].clear();
  if (db.isInitialized)
    await db.query(
      'TRUNCATE notification, notification_recipient, notification_subscription, notification_preference, notification_adder_delivery, notification_adder_vote, notification_signal_link, notification_signal_job CASCADE',
    );
});
afterAll(async () => {
  vi.unstubAllGlobals();
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

describe.skipIf(!url)('Signal delivery (real PostgreSQL)', () => {
  it('issues a one-time code for the 1694 number and stores only its hash', async () => {
    const link = await service.beginSignalLink(owner);
    expect(link).toEqual({
      url: 'https://signal.me/#p/+15550001694',
      number: '+15550001694',
      code: expect.stringMatching(/^(?:[0-9A-Z]{4}-){3}[0-9A-Z]{4}$/),
      expiresInSeconds: 600,
    });
    const stored: { code_hash: string; account_id: string | null }[] =
      await db.query(
        'SELECT code_hash, account_id FROM notification_signal_link',
      );
    expect(stored).toEqual([
      {
        code_hash: createHash('sha256').update(link.code).digest('hex'),
        account_id: null,
      },
    ]);
    expect(await service.signalStatus(owner)).toMatchObject({
      enabled: true,
      connected: false,
      consentPending: true,
    });
  });

  it('writes a test in the language the person reads', async () => {
    await connect(other, otherAci);
    await subscriptions.add(other, drep, 'ja');
    const test = signalApi();
    await service.testSignal(other);
    expect(test.sends()[0].params).toMatchObject({
      message: expect.stringContaining('1694の通知が接続されました'),
    });
  });

  it('keeps the linked account while a relink waits, then drops jobs for the old one', async () => {
    await connect();
    await subscriptions.add(owner, drep);
    await ingest('delivery-1', event());
    expect(await jobs()).toHaveLength(1);
    const { code } = await service.beginSignalLink(owner);
    expect(await service.signalStatus(owner)).toMatchObject({
      connected: true,
      consentPending: true,
      pending: 1,
    });
    await reply(code, otherAci);
    expect(await jobs()).toEqual([]);
    expect(await service.signalStatus(owner)).toMatchObject({
      connected: true,
      consentPending: false,
    });
  });

  it('queues one plain-text message per linked subscriber', async () => {
    await connect();
    await connect(other, otherAci);
    await subscriptions.add(owner, drep);
    await ingest('delivery-1', event());
    await ingest('delivery-2', event());
    expect(await jobs()).toEqual([
      expect.objectContaining({ account_id: aci, sent_at: null }),
    ]);
    expect((await jobs())[0].message).toContain(`${drep} voted Yes`);
    expect((await jobs())[0].message).not.toContain('**');
  });

  it('shows a parked message as failed and lets the owner retry it', async () => {
    await connect();
    await subscriptions.add(owner, drep);
    await ingest('delivery-1', event());
    await db.query(
      'UPDATE notification_signal_job SET attempts = $1, next_attempt_at = now()',
      [CHAT_MAX_ATTEMPTS],
    );
    expect(await service.signalStatus(owner)).toMatchObject({
      pending: 0,
      failed: 1,
    });
    expect(await service.retrySignal(owner)).toEqual({ retried: 1 });
    expect(await service.signalStatus(owner)).toMatchObject({
      pending: 1,
      failed: 0,
    });
  });

  it('honours the Signal preference and cancels unsent jobs when it or the link goes', async () => {
    await connect();
    await subscriptions.add(owner, drep);
    await ingest('delivery-1', event(10));
    expect(await jobs()).toHaveLength(1);
    await preferences.set(owner, 'followed-drep-vote', 'signal', false);
    expect(await jobs()).toEqual([]);
    await ingest('delivery-2', event(11, 1));
    expect(await jobs()).toEqual([]);
    expect(
      (await preferences.list(owner)).find(
        (row) => row.event === 'followed-drep-vote',
      )?.channels,
    ).toMatchObject({
      signal: false,
      telegram: true,
      discord: true,
      site: true,
    });
    await preferences.set(owner, 'followed-drep-vote', 'signal', true);
    await ingest('delivery-3', event(12, 2));
    expect(await jobs()).toHaveLength(1);
    await service.unlinkSignal(owner);
    expect(await jobs()).toEqual([]);
    expect((await service.signalStatus(owner)).connected).toBe(false);
  });

  it('stays off without a complete configuration and queues nothing', async () => {
    await connect();
    await subscriptions.add(owner, drep);
    expect((await unconfigured.signalStatus(owner)).enabled).toBe(false);
    await expect(unconfigured.beginSignalLink(owner)).rejects.toMatchObject({
      status: 503,
    });
    await ingestUnconfigured('delivery-1', event());
    expect(await jobs()).toEqual([]);
  });

  it('stays off while Adder notifications are switched off', async () => {
    runtimeConfig.isEnabled.mockReturnValue(false);
    expect((await service.signalStatus(owner)).enabled).toBe(false);
  });

  it('sends a test only to a linked identity, reports refusal and throttles repeats', async () => {
    await expect(service.testSignal(owner)).rejects.toMatchObject({
      status: 409,
    });
    await connect();
    const refused = signalApi({
      result: { results: [{ type: 'UNREGISTERED_FAILURE' }] },
    });
    expect(await service.testSignal(owner)).toEqual({ delivered: false });
    expect(refused.sends()).toEqual([
      expect.objectContaining({
        params: {
          recipient: [aci],
          message: expect.stringContaining('notifications are connected'),
        },
      }),
    ]);
    await expect(service.testSignal(owner)).rejects.toMatchObject({
      status: 429,
    });
    await connect(other, otherAci);
    signalApi();
    expect(await service.testSignal(other)).toEqual({ delivered: true });
  });
});
