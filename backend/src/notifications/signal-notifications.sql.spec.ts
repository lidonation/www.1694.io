import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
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
import { NotificationLanguage1797100001000 } from '../migrations/1797100001000-NotificationLanguage';
import { VotingCenterNotices1796426000000 } from '../migrations/1796426000000-VotingCenterNotices';
import { AdderNotifications } from './adder-notifications';
import { deliverVote } from './deliver-vote.fixture';
import { NotificationPreferences } from './notification-preferences';
import { NotificationSubscriptions } from './notification-subscriptions';
import { CHAT_MAX_ATTEMPTS } from './notification-lock';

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
const direct = (from: string, message: string) => ({
  envelope: { sourceUuid: from, dataMessage: { message } },
});

/** A signal-cli JSON-RPC double: `inbox` is drained once by `receive`; `send` answers sends. */
function signalApi({
  inbox = [],
  send = { result: { results: [{ type: 'SUCCESS' }] } },
}: { inbox?: unknown[]; send?: object } = {}) {
  let waiting = inbox;
  const calls: Rpc[] = [];
  const fetch = vi.fn((input: string | URL, init?: RequestInit) => {
    expect(String(input)).toBe('http://signal-cli.test:8080/api/v1/rpc');
    const request = JSON.parse(init?.body as string) as Rpc & { id: number };
    calls.push(request);
    const body =
      request.method === 'receive'
        ? { result: waiting }
        : request.method === 'send'
          ? send
          : { error: { code: -32601, message: 'Method not found' } };
    if (request.method === 'receive') waiting = [];
    return Promise.resolve(
      new Response(
        JSON.stringify({ jsonrpc: '2.0', id: request.id, ...body }),
        {
          headers: { 'Content-Type': 'application/json' },
        },
      ),
    );
  });
  vi.stubGlobal('fetch', fetch);
  return {
    fetch,
    calls,
    sends: () => calls.filter((c) => c.method === 'send'),
  };
}

// Workers share database-wide advisory locks with other spec files running in parallel, so
// a tick can be skipped; retry until it did its work.
async function until(tick: () => Promise<unknown>, done: () => boolean) {
  for (let i = 0; i < 100 && !done(); i++) {
    await tick();
    if (!done()) await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
const receive = (api: ReturnType<typeof signalApi>) =>
  until(
    () => service.receiveSignalTick(),
    () => api.calls.some((c) => c.method === 'receive'),
  );
const deliver = (api: ReturnType<typeof signalApi>) => {
  const before = api.sends().length;
  return until(
    () => service.deliverSignal(),
    () => api.sends().length > before,
  );
};
async function connect(who: typeof owner | typeof other = owner, from = aci) {
  const { code } = await service.beginSignalLink(who);
  const api = signalApi({ inbox: [direct(from, code)] });
  await receive(api);
  return api;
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

  it('links the account that sends the code, once, and confirms on Signal', async () => {
    const { code } = await service.beginSignalLink(owner);
    const api = signalApi({
      inbox: [
        direct(otherAci, 'not a code'),
        {
          envelope: {
            sourceUuid: otherAci,
            dataMessage: { message: code, groupInfo: { groupId: 'g' } },
          },
        },
        direct(aci, code.toLowerCase().replace('-', ' ')),
        direct(otherAci, code),
      ],
    });
    await receive(api);
    expect(await service.signalStatus(owner)).toMatchObject({
      connected: true,
      consentPending: false,
    });
    const stored: { account_id: string; code_hash: string | null }[] =
      await db.query(
        'SELECT account_id, code_hash FROM notification_signal_link',
      );
    expect(stored).toEqual([{ account_id: aci, code_hash: null }]);
    expect(api.sends()).toEqual([
      expect.objectContaining({
        params: {
          recipient: [aci],
          message: expect.stringContaining('Signal is connected to 1694'),
        },
      }),
    ]);
  });

  it('writes to each person in their own language, and in English without one', async () => {
    const { code } = await service.beginSignalLink(owner, 'de');
    const linked = signalApi({ inbox: [direct(aci, code)] });
    await receive(linked);
    expect(linked.sends()[0].params).toMatchObject({
      message: expect.stringContaining('Signal ist mit 1694 verbunden'),
    });
    await connect(other, otherAci);
    await subscriptions.add(owner, drep);
    await subscriptions.add(other, drep);
    await ingest('delivery-1', event());
    // The hold for a delegator notice about the same vote is covered in chat-delivery.
    await db.query(
      'UPDATE notification_adder_vote SET delegators_done_at = now()',
    );
    const api = signalApi();
    await deliver(api);
    const sent = Object.fromEntries(
      api
        .sends()
        .map(({ params }) => params as { recipient: string[]; message: string })
        .map(({ recipient, message }) => [recipient[0], message]),
    );
    expect(sent[aci]).toMatch(/^Ein DRep, dem du folgst, hat abgestimmt\n\n/);
    expect(sent[aci]).toContain('hat mit Ja über');
    expect(sent[otherAci]).toMatch(/^A DRep you follow voted\n\n/);
    await subscriptions.add(other, drep, 'ja');
    const test = signalApi();
    await service.testSignal(other);
    expect(test.sends()[0].params).toMatchObject({
      message: expect.stringContaining('1694の通知が接続されました'),
    });
  });

  it('refuses an expired or superseded code', async () => {
    const first = await service.beginSignalLink(owner);
    const second = await service.beginSignalLink(owner);
    await receive(signalApi({ inbox: [direct(aci, first.code)] }));
    expect((await service.signalStatus(owner)).connected).toBe(false);
    await db.query(
      "UPDATE notification_signal_link SET expires_at = now() - interval '1 second'",
    );
    await receive(signalApi({ inbox: [direct(aci, second.code)] }));
    expect((await service.signalStatus(owner)).connected).toBe(false);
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
    await receive(signalApi({ inbox: [direct(otherAci, code)] }));
    expect(await jobs()).toEqual([]);
    expect(await service.signalStatus(owner)).toMatchObject({
      connected: true,
      consentPending: false,
    });
  });

  it('queues one plain-text message per linked subscriber and sends it', async () => {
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
    const api = signalApi();
    await deliver(api);
    expect(api.sends()).toEqual([
      {
        jsonrpc: '2.0',
        id: expect.any(Number),
        method: 'send',
        params: { recipient: [aci], message: (await jobs())[0].message },
      },
    ]);
    expect((await jobs())[0].sent_at).not.toBeNull();
  });

  it('backs off a refused send, parks it without logging the account, and lets the owner retry', async () => {
    await connect();
    await subscriptions.add(owner, drep);
    await ingest('delivery-1', event());
    const logged = [
      vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined),
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined),
    ];
    await deliver(
      signalApi({
        send: { result: { results: [{ type: 'UNREGISTERED_FAILURE' }] } },
      }),
    );
    expect(await jobs()).toEqual([
      expect.objectContaining({ attempts: 1, sent_at: null }),
    ]);
    await db.query(
      'UPDATE notification_signal_job SET attempts = $1, next_attempt_at = now()',
      [CHAT_MAX_ATTEMPTS - 1],
    );
    await deliver(
      signalApi({ send: { error: { code: -1, message: 'Failed' } } }),
    );
    expect(await service.signalStatus(owner)).toMatchObject({
      pending: 0,
      failed: 1,
    });
    const lines = logged.flatMap((spy) => spy.mock.calls.flat().map(String));
    expect(lines.some((line) => line.includes('parked'))).toBe(true);
    for (const line of lines) expect(line).not.toContain(aci);
    expect(await service.retrySignal(owner)).toEqual({ retried: 1 });
    await deliver(signalApi());
    expect((await jobs())[0].sent_at).not.toBeNull();
  });

  it('pauses the channel when Signal rate-limits and keeps the job pending', async () => {
    await connect();
    await subscriptions.add(owner, drep);
    await ingest('delivery-1', event());
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    await deliver(
      signalApi({
        send: {
          error: {
            code: -5,
            message: 'Failed to send message due to rate limiting',
            data: {
              response: {
                results: [
                  { type: 'RATE_LIMIT_FAILURE', retryAfterSeconds: 120 },
                ],
              },
            },
          },
        },
      }),
    );
    const api = signalApi();
    await service.deliverSignal();
    expect(api.sends()).toEqual([]);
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
    const api = signalApi();
    await unconfigured.receiveSignalTick();
    await unconfigured.deliverSignal();
    expect(api.fetch).not.toHaveBeenCalled();
  });

  it('stays off while Adder notifications are switched off', async () => {
    runtimeConfig.isEnabled.mockReturnValue(false);
    const api = signalApi();
    expect((await service.signalStatus(owner)).enabled).toBe(false);
    await service.receiveSignalTick();
    await service.deliverSignal();
    expect(api.fetch).not.toHaveBeenCalled();
  });

  it('sends a test only to a linked identity, reports refusal and throttles repeats', async () => {
    await expect(service.testSignal(owner)).rejects.toMatchObject({
      status: 409,
    });
    await connect();
    const refused = signalApi({
      send: { result: { results: [{ type: 'UNREGISTERED_FAILURE' }] } },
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
