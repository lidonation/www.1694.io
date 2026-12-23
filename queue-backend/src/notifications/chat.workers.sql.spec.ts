import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { Logger } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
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
import { VotingCenterNotices1796426000000 } from '../../../backend/src/migrations/1796426000000-VotingCenterNotices';
import { NotificationSubscriptions1797001006000 } from '../../../backend/src/migrations/1797001006000-NotificationSubscriptions';
import { AdderNotifications1797001007000 } from '../../../backend/src/migrations/1797001007000-AdderNotifications';
import { NotificationPreferences1797001015000 } from '../../../backend/src/migrations/1797001015000-NotificationPreferences';
import { DiscordNotifications1797001016754 } from '../../../backend/src/migrations/1797001016754-DiscordNotifications';
import { GovernanceActionNotices1797001101000 } from '../../../backend/src/migrations/1797001101000-GovernanceActionNotices';
import { DelegatedDrepVoteNotices1797001104000 } from '../../../backend/src/migrations/1797001104000-DelegatedDrepVoteNotices';
import { SignalNotifications1797001107000 } from '../../../backend/src/migrations/1797001107000-SignalNotifications';
import { ChatJobDestinations1797001113000 } from '../../../backend/src/migrations/1797001113000-ChatJobDestinations';
import { NotificationLanguage1797100001000 } from '../../../backend/src/migrations/1797100001000-NotificationLanguage';
import { ChatChannelPause1797300000000 } from '../../../backend/src/migrations/1797300000000-ChatChannelPause';
import { RuntimeConfigService } from '../runtime-config/shared/runtime-config.service';
import schedules from '../scheduler/recurring-jobs.json';
import {
  DiscordWorker,
  SignalRepliesWorker,
  SignalWorker,
  TelegramWorker,
} from './chat.workers';
import { CHAT_CHANNELS, chatChannelNames } from './shared/chat-channels';
import { ChatLinks } from './shared/chat-links';
import {
  CHAT_MAX_ATTEMPTS,
  SIGNAL_RECEIVE_LOCK,
} from './shared/notification-lock';
import { signalLinkCode } from './shared/signal';

const url =
  process.env.ADDER_TEST_DATABASE_URL ?? process.env.QUOTA_TEST_DB_URL;
// A database of its own: advisory locks are per database.
const name = `test_workers_${randomUUID().replaceAll('-', '')}`;
const admin = new DataSource({ type: 'postgres', url });
const db = new DataSource({
  type: 'postgres',
  url: url && Object.assign(new URL(url), { pathname: `/${name}` }).toString(),
});
const settings = {
  NOTIFICATION_SITE_ORIGIN: 'https://preview.1694.io',
  NOTIFICATION_TELEGRAM_BOT_TOKEN: 'unit-test-telegram',
  NOTIFICATION_DISCORD_BOT_TOKEN: 'unit-test-discord',
  NOTIFICATION_SIGNAL_RPC_URL: 'http://signal-cli.test:8080',
  NOTIFICATION_SIGNAL_NUMBER: '+15550001694',
};
const runtimeConfig = { isEnabled: vi.fn(() => true) };
const text = 'Private message text';
const aci = '0f8a1c2e-3b4d-4e5f-8a9b-0c1d2e3f4a5b';
const channels = {
  telegram: {
    worker: TelegramWorker,
    destination: '4242424242',
    request: { chat_id: '4242424242', text },
  },
  discord: {
    worker: DiscordWorker,
    destination: '223456789012345678',
    request: { content: text, allowed_mentions: { parse: [] } },
  },
  signal: {
    worker: SignalWorker,
    destination: aci,
    request: { method: 'send', params: { recipient: [aci], message: text } },
  },
};
const workers = [
  ...Object.values(channels).map(({ worker }) => worker),
  SignalRepliesWorker,
];
type AnyWorker = (typeof workers)[number];

/** A queue pod's worker, built by Nest as the app builds it. */
const pod = async <T extends AnyWorker>(
  worker: T,
  env: object = settings,
  source = db,
) => {
  const module = await Test.createTestingModule({
    providers: [
      worker,
      { provide: getDataSourceToken('default'), useValue: source },
      { provide: ConfigService, useValue: new ConfigService({ ...env }) },
      { provide: RuntimeConfigService, useValue: runtimeConfig },
    ],
  }).compile();
  return module.get<InstanceType<T>>(worker);
};

const json = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
type Call = { url: string; body: Record<string, unknown> };

/** Telegram, Discord and signal-cli in one double; `answer` replaces a message send. */
function providers(answer?: () => Promise<Response>, inbox: unknown[] = []) {
  const sends: Call[] = [];
  let waiting = inbox;
  vi.stubGlobal('fetch', (input: string | URL, init: RequestInit) => {
    const target = String(input);
    const body = JSON.parse(init.body as string) as Call['body'];
    if (target.endsWith('/users/@me/channels'))
      return json({ id: '323456789012345678' });
    if (body.method === 'receive') {
      const result = waiting;
      waiting = [];
      return json({ jsonrpc: '2.0', id: 1, result });
    }
    sends.push({ url: target, body });
    if (answer) return answer();
    return target.includes('telegram')
      ? json({ ok: true })
      : json({ id: '1', result: { results: [{ type: 'SUCCESS' }] } });
  });
  return sends;
}

async function owe(channel: keyof typeof channels, destination?: string) {
  const { link, job, destination: column } = CHAT_CHANNELS[channel];
  const to = destination ?? channels[channel].destination;
  await db.query(`INSERT INTO ${link} (recipient, ${column}) VALUES ($1, $2)`, [
    `r-${to}`,
    to,
  ]);
  await db.query(
    `INSERT INTO ${job} (recipient, ${column}, message, notice_key, event)
     VALUES ($1, $2, $3, $1, 'new-action')`,
    [`r-${to}`, to, text],
  );
}
const owed = (
  channel: keyof typeof channels,
): Promise<{ attempts: number; sent_at: Date | null }[]> =>
  db.query(
    `SELECT attempts, sent_at FROM ${CHAT_CHANNELS[channel].job} ORDER BY id`,
  );
const failure = (work: Promise<unknown>) =>
  work.then(
    () => {
      throw new Error('The job did not fail');
    },
    (error: Error) => error,
  );

beforeAll(async () => {
  if (!url) return;
  await admin.initialize();
  await admin.query(`CREATE DATABASE ${name}`);
  await db.initialize();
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
      new DiscordNotifications1797001016754(),
      new GovernanceActionNotices1797001101000(),
      new SignalNotifications1797001107000(),
      new NotificationPreferences1797001015000(),
      new ChatJobDestinations1797001113000(),
      new NotificationLanguage1797100001000(),
      new ChatChannelPause1797300000000(),
    ])
      await migration.up(runner);
  } finally {
    await runner.release();
  }
});
beforeEach(async () => {
  runtimeConfig.isEnabled.mockReset().mockReturnValue(true);
  for (const level of ['warn', 'error'] as const)
    vi.spyOn(Logger.prototype, level).mockImplementation(() => undefined);
  if (!db.isInitialized) return;
  const tables = Object.values(CHAT_CHANNELS).flatMap((c) => [c.link, c.job]);
  await db.query(
    `TRUNCATE ${tables.join(', ')}, notification_recipient, notification_chat_pause CASCADE`,
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(async () => {
  if (db.isInitialized) await db.destroy();
  if (!admin.isInitialized) return;
  await admin.query(`DROP DATABASE IF EXISTS ${name}`);
  await admin.destroy();
});

describe('chat schedules', () => {
  const chat = schedules.filter(({ queue }) =>
    /^(telegram|discord|signal)-/.test(queue),
  );

  it('keep the pace of the backend timers, carry no data and are never retried by BullMQ', () => {
    expect(
      Object.fromEntries(chat.map((job) => [job.queue, job.every])),
    ).toEqual({
      'telegram-messages': 5000,
      'discord-messages': 5000,
      'signal-messages': 5000,
      'signal-replies': 3000,
    });
    for (const { data, opts } of chat) {
      expect(data).toEqual({});
      expect(opts).toMatchObject({ attempts: 1 });
    }
  });

  it('cover every registered channel', () => {
    expect(Object.keys(channels).sort()).toEqual([...chatChannelNames].sort());
  });
});

describe.skipIf(!url)('Chat workers (real PostgreSQL)', () => {
  describe.each(chatChannelNames)('%s', (channel) => {
    const { worker, destination, request } = channels[channel];

    it('sends one queued message once with two pods running', async () => {
      await owe(channel);
      const sends = providers();
      const pods = await Promise.all([pod(worker), pod(worker)]);
      const results = await Promise.all(pods.map((p) => p.process()));
      // A pod that found the claim lock busy tries again on its next run.
      results.push(...(await Promise.all(pods.map((p) => p.process()))));
      expect(sends).toHaveLength(1);
      expect(sends[0].body).toMatchObject(request);
      expect((await owed(channel))[0].sent_at).not.toBeNull();
      expect(results).toContainEqual({
        sent: 1,
        retrying: 0,
        parked: 0,
        unreachable: 0,
        returned: 0,
      });
      expect(JSON.stringify(results)).not.toMatch(
        new RegExp(`${destination}|${text}`),
      );
    });

    it('makes both pods wait after a 429, without failing or spending the attempt', async () => {
      await owe(channel);
      const sends = providers(() => json({ retry_after: 60 }, 429));
      expect(await (await pod(worker)).process()).toMatchObject({
        reason: 'rate-limited',
        returned: 1,
      });
      expect(await (await pod(worker)).process()).toEqual({
        skipped: 'rate-limited',
      });
      expect(sends).toHaveLength(1);
      expect(await owed(channel)).toEqual([{ attempts: 0, sent_at: null }]);
    });

    it.each([
      ['times out', () => Promise.reject(new Error(`timeout ${destination}`))],
      ['answers 502', () => json({ echo: destination }, 502)],
    ])(
      'fails the job after the whole batch when the provider %s, naming no one',
      async (_case, broken) => {
        const second = destination.replace(/\d$/, '0').replace(/b$/, 'c');
        await owe(channel);
        await owe(channel, second);
        const sends = providers(broken);
        const error = await failure((await pod(worker)).process());
        expect(error.message).toContain('2 could not reach the provider');
        expect(sends).toHaveLength(2);
        expect((await owed(channel)).map((job) => job.attempts)).toEqual([
          1, 1,
        ]);
        // BullMQ stores the message and the stack, and the dashboard shows them.
        const logged = vi.mocked(Logger.prototype.warn).mock.calls.join();
        for (const value of [destination, second, text, 'unit-test'])
          expect(`${error.message}${error.stack}${logged}`).not.toContain(
            value,
          );
      },
    );

    it('succeeds on a refusal until it uses up the last attempt', async () => {
      await owe(channel);
      providers(() => json({ ok: false, error: { code: -1 } }, 400));
      const only = await pod(worker);
      expect(await only.process()).toMatchObject({ sent: 0, retrying: 1 });
      await db.query(
        `UPDATE ${CHAT_CHANNELS[channel].job} SET attempts = $1, next_attempt_at = now()`,
        [CHAT_MAX_ATTEMPTS - 1],
      );
      const error = await failure(only.process());
      expect(error.message).toContain('1 used the last attempt');
    });

    it('succeeds with a reason when nothing is due, it is switched off or has no credentials', async () => {
      const sends = providers();
      expect(await (await pod(worker)).process()).toEqual({
        skipped: 'nothing-due',
      });
      await owe(channel);
      expect(await (await pod(worker, {})).process()).toEqual({
        skipped: 'not-configured',
      });
      runtimeConfig.isEnabled.mockReturnValue(false);
      expect(await (await pod(worker)).process()).toEqual({
        skipped: 'switched-off',
      });
      expect(sends).toEqual([]);
    });
  });

  it('fails every job when the database cannot be reached, quoting no address', async () => {
    const down = new DataSource({
      type: 'postgres',
      url: 'postgres://nobody@127.0.0.1:1/none',
    });
    providers();
    for (const worker of workers) {
      const error = await failure(
        (await pod(worker, settings, down)).process(),
      );
      expect(error.message).toMatch(/: database error \w+$/);
    }
  });

  it('writes in the language the recipient chose, and links to the site', async () => {
    await owe('telegram');
    await db.query(
      `INSERT INTO notification_recipient (recipient, role, credential, locale)
       VALUES ($1, 'drep', 'd1', 'de')`,
      [`r-${channels.telegram.destination}`],
    );
    await db.query('UPDATE notification_telegram_job SET content = $1::jsonb', [
      JSON.stringify({
        kind: 'followedVote',
        values: { drep: 'Ada', vote: 'Yes', title: 'Budget', titled: 'yes' },
        links: { open: '/dreps/ada' },
      }),
    ]);
    const sends = providers();
    await (await pod(TelegramWorker)).process();
    expect(sends[0].body.text).toMatch(/^Ein DRep, dem du folgst/);
    expect(sends[0].body.text).toContain('https://preview.1694.io/dreps/ada');
  });
});

describe.skipIf(!url)('Signal replies (real PostgreSQL)', () => {
  const recipient = 'voting-center:delegator:stake1';
  const links = new ChatLinks(db, 'signal');
  const issue = async (to = recipient) => {
    const code = signalLinkCode();
    await links.begin(to, createHash('sha256').update(code).digest('hex'));
    return code;
  };
  const direct = (message: string, from = aci) => ({
    envelope: { sourceUuid: from, dataMessage: { message } },
  });
  const otherAci = aci.replace(/^0/, '1');

  it('links the account that sends the code, once, and confirms in its language', async () => {
    const code = await issue();
    await db.query(
      `INSERT INTO notification_recipient (recipient, role, credential, locale)
       VALUES ($1, 'delegator', 'stake1', 'de')`,
      [recipient],
    );
    const sends = providers(undefined, [
      direct('not a code', otherAci),
      {
        envelope: {
          sourceUuid: otherAci,
          dataMessage: { message: code, groupInfo: { groupId: 'g' } },
        },
      },
      direct(code.toLowerCase().replace('-', ' ')),
      direct(code, otherAci),
    ]);
    const result = await (await pod(SignalRepliesWorker)).process();
    expect(result).toEqual({
      read: 3,
      linked: 1,
      notLinked: 0,
      unconfirmed: 0,
    });
    expect(await links.destination(recipient)).toBe(aci);
    expect(sends.map(({ body }) => body.params)).toEqual([
      {
        recipient: [aci],
        message: expect.stringContaining('Signal ist mit 1694 verbunden'),
      },
    ]);
  });

  it('refuses a superseded and an expired code', async () => {
    const old = await issue();
    const code = await issue();
    providers(undefined, [direct(old)]);
    await (await pod(SignalRepliesWorker)).process();
    expect(await links.destination(recipient)).toBeNull();
    await db.query(
      "UPDATE notification_signal_link SET expires_at = now() - interval '1 second'",
    );
    providers(undefined, [direct(code)]);
    expect(await (await pod(SignalRepliesWorker)).process()).toMatchObject({
      read: 1,
      linked: 0,
    });
    expect(await links.destination(recipient)).toBeNull();
  });

  it('leaves the inbox alone while another pod reads it', async () => {
    const receive = vi.fn(() => json({ result: [] }));
    vi.stubGlobal('fetch', receive);
    const runner = db.createQueryRunner();
    await runner.startTransaction();
    try {
      await runner.query(SIGNAL_RECEIVE_LOCK);
      expect(await (await pod(SignalRepliesWorker)).process()).toEqual({
        skipped: 'busy',
      });
      expect(receive).not.toHaveBeenCalled();
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it.each([
    ['is down', () => Promise.reject(new Error(`refused ${aci}`))],
    ['answers with an error', () => json({ error: { code: -3 } })],
  ])('fails the job when the daemon %s', async (_case, broken) => {
    vi.stubGlobal('fetch', broken);
    const error = await failure((await pod(SignalRepliesWorker)).process());
    expect(error.message).toBe(
      'Signal replies: the daemon could not be reached',
    );
  });

  it('links everyone it can before failing for an undelivered confirmation', async () => {
    const other = 'voting-center:drep:stake1';
    const inbox = [direct(await issue()), direct(await issue(other), otherAci)];
    providers(() => Promise.reject(new Error('timeout')), inbox);
    const error = await failure((await pod(SignalRepliesWorker)).process());
    expect(error.message).toBe(
      'Signal replies: 2 linked, 0 not linked, 2 not told',
    );
    expect(await links.destination(recipient)).toBe(aci);
    expect(await links.destination(other)).toBe(otherAci);
  });

  it('succeeds with a reason when there is nothing to read, or Signal is off', async () => {
    providers();
    expect(await (await pod(SignalRepliesWorker)).process()).toEqual({
      skipped: 'nothing-due',
    });
    expect(await (await pod(SignalRepliesWorker, {})).process()).toEqual({
      skipped: 'not-configured',
    });
    runtimeConfig.isEnabled.mockReturnValue(false);
    expect(await (await pod(SignalRepliesWorker)).process()).toEqual({
      skipped: 'switched-off',
    });
  });
});
