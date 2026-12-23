import { ConfigService } from '@nestjs/config';
import {
  Credential,
  DRep,
  Ed25519KeyHash,
  RewardAddress,
} from '@emurgo/cardano-serialization-lib-nodejs';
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
import type { ActionSurveyReads } from '../governance-core/action-surveys/action-survey-reads';
import type { GovernanceIdentity } from '../governance-core/auth/governance-session.contract';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GatewayActions } from '../governance-core/governance/gateway-actions';
import { VotingCenterNotices1796426000000 } from '../../../backend/src/migrations/1796426000000-VotingCenterNotices';
import { NotificationSubscriptions1797001006000 } from '../../../backend/src/migrations/1797001006000-NotificationSubscriptions';
import { AdderNotifications1797001007000 } from '../../../backend/src/migrations/1797001007000-AdderNotifications';
import { DelegatedDrepVoteNotices1797001104000 } from '../../../backend/src/migrations/1797001104000-DelegatedDrepVoteNotices';
import { NotificationPreferences1797001015000 } from '../../../backend/src/migrations/1797001015000-NotificationPreferences';
import { DiscordNotifications1797001016754 } from '../../../backend/src/migrations/1797001016754-DiscordNotifications';
import { SignalNotifications1797001107000 } from '../../../backend/src/migrations/1797001107000-SignalNotifications';
import { NotificationLanguage1797100001000 } from '../../../backend/src/migrations/1797100001000-NotificationLanguage';
import { GovernanceActionNotices1797001101000 } from '../../../backend/src/migrations/1797001101000-GovernanceActionNotices';
import { PollNotices1797001102000 } from '../../../backend/src/migrations/1797001102000-PollNotices';
import { ChatDelivery } from '../governance-core/notifications/chat-delivery';
import { NotificationPreferences } from '../governance-core/notifications/notification-preferences';
import {
  noticeRecipient,
  type VotingCenterNoticeEvent,
} from '../governance-core/notifications/voting-center-notice.contract';
import { VotingCenterNotices } from '../governance-core/notifications/voting-center-notices';
import { GovernanceActionNotices } from './governance-action-notices';
import { Held } from './notice-job';

const reads = vi.hoisted(() => ({
  votes: new Map<string, string[]>(),
  answers: new Map<string, string[]>(),
  broken: new Set<string>(),
  polls: [] as {
    kind: 'poll_published' | 'poll_response';
    tx_hash: string;
    index: number;
    title: string;
  }[],
  pollFeed: 0,
  pollQuery: {},
  surveys: new Map<string, Record<string, unknown>>(),
}));
vi.mock('../governance-core/voting-center/drep-queue.chain', () => ({
  drepVotes: (_: unknown, credential: string, refs: string[]) =>
    reads.broken.has(credential)
      ? Promise.reject(new Error('gateway down'))
      : Promise.resolve(
          new Map(
            (reads.votes.get(credential) ?? [])
              .filter((ref) => refs.includes(ref))
              .map((ref) => [ref, { vote: 'yes' }]),
          ),
        ),
}));
vi.mock('../governance-core/voting-center/delegator-signals', () => ({
  readSignals: (_: unknown, __: unknown, address: string) =>
    reads.broken.has(address)
      ? Promise.reject(new Error('gateway down'))
      : Promise.resolve({
          snapshot: { slot: '1', epoch: 615 },
          answers: (reads.answers.get(address) ?? []).map((action) => ({
            action,
            choice: 'yes',
            slot: '1',
            tx_index: 0,
          })),
        }),
}));
vi.mock('../governance-core/activity/gateway-poll-activity', () => ({
  readPollEvents: (_: unknown, query: Record<string, unknown>) => {
    reads.pollFeed += 1;
    reads.pollQuery = query;
    return Promise.resolve(reads.polls);
  },
}));
vi.mock('../governance-core/governance-actions/action-summaries', () => ({
  readActionSummaries: (_: unknown, refs: string[]) =>
    Promise.resolve(
      new Map(
        refs.map((ref) => [
          ref,
          { ref, title: `Action ${ref.slice(0, 4)}`, type: 'info' },
        ]),
      ),
    ),
}));

const url = process.env.ADDER_TEST_DATABASE_URL;
const schema = `test_action_notices_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const config = new ConfigService({
  NOTIFICATION_SITE_ORIGIN: 'https://preview.1694.io',
  NOTIFICATION_TELEGRAM_BOT_TOKEN: 'unit-test-not-a-real-token',
  NOTIFICATION_DISCORD_CLIENT_ID: '123456789012345678',
  NOTIFICATION_DISCORD_CLIENT_SECRET: 'unit-test-client-secret',
  NOTIFICATION_DISCORD_BOT_TOKEN: 'unit-test-not-a-real-token',
  NOTIFICATION_DISCORD_REDIRECT_URI:
    'https://api.example.test/voting-center/discord/callback',
  NOTIFICATION_SIGNAL_RPC_URL: 'http://signal-cli.test:8080',
  NOTIFICATION_SIGNAL_NUMBER: '+15550001694',
});
const notices = new VotingCenterNotices(db, config);
const preferences = new NotificationPreferences(db);

const keyHash = (c: string) => Ed25519KeyHash.from_hex(c.repeat(56));
const drepId = (c: string) => DRep.new_key_hash(keyHash(c)).to_bech32(true);
const stake = (c: string) =>
  RewardAddress.new(0, Credential.from_keyhash(keyHash(c)))
    .to_address()
    .to_bech32();
const voter = { role: 'drep', credential: drepId('a') } as const;
const idle = { role: 'drep', credential: drepId('b') } as const;
const answerer = { role: 'delegator', credential: stake('c') } as const;
const silent = { role: 'delegator', credential: stake('d') } as const;

const ref = (c: string) => `${c.repeat(64)}#0`;
const gatewayAction = (c: string, expiration: number) => ({
  tx_hash: c.repeat(64),
  cert_index: 0,
  expiration,
});

const state = {
  epoch: 610,
  actions: [] as ReturnType<typeof gatewayAction>[],
  surveyed: new Set<string>(),
  epochEnd: '2026-12-24T21:44:51Z',
};
const gateway = {
  point: () => Promise.resolve({ epoch: state.epoch, updatedAt: '' }),
  openActions: () => Promise.resolve(state.actions),
  epochBounds: (epochs: number[]) =>
    Promise.resolve(
      new Map(epochs.map((e) => [e, { start: '', end: state.epochEnd }])),
    ),
} as unknown as GatewayActions;
const surveys = {
  source: () => ({
    owner: 'f'.repeat(56),
    surveys: {
      details: (wanted: { txHash: string; index: number }[]) =>
        Promise.resolve(
          new Map(
            wanted.flatMap(({ txHash, index }) => {
              const key = `${txHash}#${index}`;
              const found = reads.surveys.get(key);
              return found ? [[key, found]] : [];
            }),
          ),
        ),
    },
  }),
  roleAssignments: (_: number, listed: { tx_hash: string }[]) =>
    Promise.resolve(
      new Map(
        listed.map((a) => [
          `${a.tx_hash}#0`,
          { stakeholder: state.surveyed.has(`${a.tx_hash}#0`) ? {} : null },
        ]),
      ),
    ),
} as unknown as ActionSurveyReads;
const producer = new GovernanceActionNotices(
  db,
  gateway,
  {} as BlockfrostService,
  surveys,
  notices,
  { isEnabled: () => true },
);
const withoutFeed = new GovernanceActionNotices(
  db,
  gateway,
  {} as BlockfrostService,
  surveys,
  notices,
  { isEnabled: (id: string) => id !== 'activity-feed-cip179' },
);

/** One half of a run, failing as the job does when it had to hold something. */
const produce = async (at: Date) => {
  const held = new Held();
  const actions = await producer.produce(at, held);
  return held.settle({ actions });
};
const producePolls = async (at: Date) => {
  const held = new Held();
  const polls = await producer.producePolls(at, held);
  return held.settle({ polls });
};

const inbox = (): Promise<{ recipient: string; dedupeKey: string }[]> =>
  db.query(
    'SELECT recipient, "dedupeKey" FROM notification ORDER BY recipient, "dedupeKey"',
  );
const jobs = (
  table = 'notification_telegram_job',
): Promise<
  { recipient: string; notice_key: string; event: string; message: string }[]
> =>
  db.query(
    `SELECT recipient, notice_key, event, message FROM ${table} ORDER BY id`,
  );
const link = (owner: GovernanceIdentity, chat = '42') =>
  db.query(
    'INSERT INTO notification_telegram_link (recipient, chat_id) VALUES ($1, $2)',
    [noticeRecipient(owner), chat],
  );
const now = new Date('2026-12-19T12:00:00Z');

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
    await new NotificationPreferences1797001015000().up(runner);
    await new DiscordNotifications1797001016754().up(runner);
    await new GovernanceActionNotices1797001101000().up(runner);
    await new PollNotices1797001102000().up(runner);
    await new SignalNotifications1797001107000().up(runner);
    await new NotificationLanguage1797100001000().up(runner);
  } finally {
    await runner.release();
  }
});
beforeEach(async () => {
  Object.assign(state, {
    epoch: 610,
    actions: [],
    surveyed: new Set(),
    epochEnd: '2026-12-24T21:44:51Z',
  });
  reads.votes.clear();
  reads.answers.clear();
  reads.broken.clear();
  reads.polls = [];
  reads.pollFeed = 0;
  reads.pollQuery = {};
  reads.surveys.clear();
  if (db.isInitialized)
    await db.query(
      `TRUNCATE notification, notification_preference, notification_telegram_link,
      notification_telegram_job, notification_discord_link, notification_discord_job,
      notification_signal_link, notification_signal_job, notification_recipient, notification_action_receipt CASCADE`,
    );
});
afterAll(async () => {
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

const register = () =>
  Promise.all([voter, idle, answerer, silent].map((o) => notices.register(o)));

describe.skipIf(!url)(
  'Voting Center notices in chats (real PostgreSQL)',
  () => {
    const action = {
      id: ref('e'),
      title: 'Fund *it*',
      type: 'info',
      expiry: 612,
    };
    const opened: VotingCenterNoticeEvent = {
      kind: 'GovActionIndexed',
      action,
      recipients: [voter, idle],
      at: now,
      epoch: 610,
    };

    it('queues a notice for each linked chat the recipient keeps on, once', async () => {
      await link(voter);
      await db.query(
        "INSERT INTO notification_discord_link (recipient, user_id) VALUES ($1, '7')",
        [noticeRecipient(voter)],
      );
      await db.query(
        "INSERT INTO notification_signal_link (recipient, account_id) VALUES ($1, 'aci-7')",
        [noticeRecipient(voter)],
      );
      await notices.accept(opened);
      await notices.accept(opened);
      expect(await inbox()).toHaveLength(2);
      expect(await jobs()).toEqual([
        {
          recipient: noticeRecipient(voter),
          notice_key: `new-action:drep:${action.id}`,
          event: 'new-action',
          message: expect.stringContaining(
            `Open it: https://preview.1694.io/voting-center/actions/${encodeURIComponent(action.id)}`,
          ),
        },
      ]);
      expect((await jobs())[0].message).toContain(
        '“Fund *it*”, an info action',
      );
      expect(await jobs('notification_discord_job')).toEqual([
        expect.objectContaining({
          notice_key: `new-action:drep:${action.id}`,
          message: expect.stringMatching(
            /^\*\*New action to vote on\*\*\n“Fund \\\*it\\\*”/,
          ),
        }),
      ]);
      // Signal reads plain text, like Telegram.
      expect(await jobs('notification_signal_job')).toEqual([
        expect.objectContaining({
          notice_key: `new-action:drep:${action.id}`,
          event: 'new-action',
          message: (await jobs())[0].message,
        }),
      ]);
    });

    it('honours each channel preference on its own', async () => {
      await link(voter);
      await preferences.set(voter, 'new-action', 'telegram', false);
      await preferences.set(idle, 'new-action', 'site', false);
      await link(idle, '43');
      await notices.accept(opened);
      expect((await inbox()).map((r) => r.recipient)).toEqual([
        noticeRecipient(voter),
      ]);
      expect((await jobs()).map((j) => j.recipient)).toEqual([
        noticeRecipient(idle),
      ]);
    });

    it('keeps the inbox always on for account notices, but lets chats switch off', async () => {
      await expect(
        preferences.set(voter, 'note-hidden', 'site', false),
      ).rejects.toThrow('not available');
      await preferences.set(voter, 'note-hidden', 'telegram', false);
      const row = (await preferences.list(voter)).find(
        (r) => r.event === 'note-hidden',
      );
      expect(row).toEqual({
        event: 'note-hidden',
        channels: { site: true, telegram: false, discord: true, signal: true },
        fixed: ['site'],
      });
      await link(voter);
      await notices.accept({
        kind: 'NoteHidden',
        noteId: 'n1',
        decisionId: 'd1',
        author: voter,
        action,
        at: now,
      });
      expect(await inbox()).toHaveLength(1);
      expect(await jobs()).toEqual([]);
    });

    it('switching an event off cancels only that event’s unsent chat jobs', async () => {
      await link(voter);
      await notices.accept(opened);
      await notices.accept({
        kind: 'ActionFinalDay',
        action,
        closesAt: new Date('2026-12-20T00:00:00Z'),
        participants: [{ recipient: voter, completed: false }],
        at: now,
      });
      await preferences.set(voter, 'deadline', 'telegram', false);
      expect((await jobs()).map((j) => j.event)).toEqual(['new-action']);
    });

    it('drops unsent chat jobs with a rolled-back notice', async () => {
      await link(silent);
      await notices.accept({
        kind: 'DRepVoteSeen',
        action,
        at: now,
        txId: 'vote1',
        slot: 1,
        drepName: 'Ada',
        vote: 'Yes',
        delegators: [{ recipient: silent }],
      });
      expect(await jobs()).toHaveLength(1);
      await notices.rollback({
        kind: 'VoteRolledBack',
        txId: 'vote1',
        actionId: action.id,
      });
      expect(await inbox()).toEqual([]);
      expect(await jobs()).toEqual([]);
    });

    it('drops rolled-back chat jobs even for someone whose inbox is off', async () => {
      await link(silent);
      await link(answerer, '43');
      await preferences.set(silent, 'delegated-drep-vote', 'site', false);
      await preferences.set(answerer, 'drep-reply', 'site', false);
      await notices.accept({
        kind: 'DRepVoteSeen',
        action,
        at: now,
        txId: 'vote2',
        slot: 2,
        drepName: 'Ada',
        vote: 'No',
        delegators: [{ recipient: silent }],
      });
      await notices.accept({
        kind: 'DRepReplyPosted',
        action,
        at: now,
        replyId: 'reply1',
        drepId: 'drep1ada',
        drepName: 'Ada',
        text: 'Thanks',
        delegators: [
          { recipient: answerer, answer: { choice: 'Yes', responseId: 'r1' } },
        ],
      });
      expect(await inbox()).toEqual([]);
      expect(await jobs()).toHaveLength(2);
      await notices.rollback({
        kind: 'VoteRolledBack',
        txId: 'vote2',
        actionId: action.id,
      });
      await notices.rollback({ kind: 'ResponseRolledBack', responseId: 'r1' });
      expect(await jobs()).toEqual([]);
    });

    it('bounds an untrusted action title', async () => {
      await link(voter);
      await notices.accept({
        ...opened,
        action: { ...action, title: 'x'.repeat(5000) },
      });
      const [job] = await jobs();
      expect(job.message.length).toBeLessThan(2000);
      expect(job.message).toContain(`${'x'.repeat(200)}…`);
    });

    it('delivers a notice job with no DRep subscription behind it', async () => {
      await link(voter);
      await notices.accept(opened);
      const send = vi.fn(() => Promise.resolve(true));
      // Specs in other files share the advisory lock; a busy tick is skipped, so retry.
      const delivery = new ChatDelivery(db, 'telegram');
      for (let i = 0; i < 50 && !send.mock.calls.length; i++) {
        await delivery.deliver(() => true, send);
        if (!send.mock.calls.length)
          await new Promise((r) => setTimeout(r, 20));
      }
      expect(send).toHaveBeenCalledWith(
        '42',
        expect.stringContaining('New action to vote on'),
      );
      const [sent]: { sent_at: Date | null }[] = await db.query(
        'SELECT sent_at FROM notification_telegram_job',
      );
      expect(sent.sent_at).not.toBeNull();
    });

    it('registers an identity when it reads its inbox', async () => {
      await notices.list(voter);
      await notices.list(voter);
      expect(
        await db.query(
          'SELECT recipient, role, credential FROM notification_recipient',
        ),
      ).toEqual([
        {
          recipient: noticeRecipient(voter),
          role: 'drep',
          credential: voter.credential,
        },
      ]);
    });
  },
);

describe.skipIf(!url)('Governance action producer (real PostgreSQL)', () => {
  it('records the open backlog silently, then announces each new action once', async () => {
    await register();
    state.actions = [gatewayAction('1', 616)];
    await produce(now);
    expect(await inbox()).toEqual([]);

    state.actions.push(gatewayAction('2', 616));
    state.surveyed.add(ref('2'));
    await Promise.all([produce(now), produce(now)]);
    await produce(now);
    expect(await inbox()).toEqual(
      [
        {
          recipient: noticeRecipient(silent),
          dedupeKey: `new-action:delegator:${ref('2')}`,
        },
        {
          recipient: noticeRecipient(answerer),
          dedupeKey: `new-action:delegator:${ref('2')}`,
        },
        {
          recipient: noticeRecipient(voter),
          dedupeKey: `new-action:drep:${ref('2')}`,
        },
        {
          recipient: noticeRecipient(idle),
          dedupeKey: `new-action:drep:${ref('2')}`,
        },
      ].sort(
        (a, b) =>
          a.recipient.localeCompare(b.recipient) ||
          a.dedupeKey.localeCompare(b.dedupeKey),
      ),
    );
  });

  it('reminds only those who have not voted or answered, at the final epoch and the final day', async () => {
    await register();
    await produce(now);
    state.epoch = 616;
    state.actions = [gatewayAction('3', 616)];
    state.surveyed.add(ref('3'));
    await db.query(
      "INSERT INTO notification_action_receipt (action_id, stage) VALUES ($1, 'opened'), ($1, 'survey')",
      [ref('3')],
    );
    reads.votes.set(voter.credential, [ref('3')]);
    reads.answers.set(answerer.credential, [ref('3')]);
    await produce(now);
    const reminded = async (prefix: string) =>
      (await inbox())
        .filter((r) => r.dedupeKey.startsWith(prefix))
        .map((r) => r.recipient)
        .sort();
    expect(await reminded('deadline:')).toEqual(
      [noticeRecipient(idle), noticeRecipient(silent)].sort(),
    );
    expect(await reminded('deadline-day:')).toEqual([]);

    state.epochEnd = '2026-12-20T06:00:00Z';
    await produce(now);
    await produce(now);
    expect(await reminded('deadline-day:')).toEqual(
      [noticeRecipient(idle), noticeRecipient(silent)].sort(),
    );
  });

  it('never tells someone whose record could not be read that they have not voted', async () => {
    await register();
    await produce(now);
    state.epoch = 616;
    state.actions = [gatewayAction('4', 616)];
    await db.query(
      "INSERT INTO notification_action_receipt (action_id, stage) VALUES ($1, 'opened')",
      [ref('4')],
    );
    reads.broken.add(idle.credential);
    await expect(produce(now)).rejects.toThrow(/^1 held .*actions: 1\)$/);
    expect((await inbox()).map((r) => r.recipient)).toEqual([
      noticeRecipient(voter),
    ]);
  });

  it('defers reminders when no participant record can be read, but still announces new actions', async () => {
    await register();
    await produce(now);
    state.epoch = 616;
    state.actions = [gatewayAction('5', 616), gatewayAction('6', 620)];
    await db.query(
      "INSERT INTO notification_action_receipt (action_id, stage) VALUES ($1, 'opened')",
      [ref('5')],
    );
    reads.broken.add(voter.credential).add(idle.credential);
    await expect(produce(now)).rejects.toThrow(/^1 held .*actions: 1\)$/);
    expect((await inbox()).map((r) => r.dedupeKey)).toEqual([
      `new-action:drep:${ref('6')}`,
      `new-action:drep:${ref('6')}`,
    ]);
    reads.broken.clear();
    await produce(now);
    expect(
      (await inbox())
        .filter((r) => r.dedupeKey.startsWith('deadline:'))
        .map((r) => r.recipient)
        .sort(),
    ).toEqual([noticeRecipient(voter), noticeRecipient(idle)].sort());
  });
});

describe.skipIf(!url)('Standalone poll notices (real PostgreSQL)', () => {
  const pool = { role: 'spo', credential: 'pool1test' } as const;
  const poll = (c: string, detail: Record<string, unknown> = {}) => {
    const txHash = c.repeat(64);
    reads.polls.push({
      kind: 'poll_published',
      tx_hash: txHash,
      index: 0,
      title: `Feed title ${c}`,
    });
    reads.surveys.set(`${txHash}#0`, {
      tx_hash: txHash,
      survey_index: 0,
      title: `Poll ${c}`,
      valid: true,
      cancellation: null,
      linked_actions: [],
      owner: { kind: 0, hash: '1'.repeat(56) },
      end_epoch: 640,
      eligible_roles: [0, 3],
      ...detail,
    });
    return `${txHash}#0`;
  };
  const invited = async () =>
    (await inbox())
      .filter((n) => n.dedupeKey.startsWith('new-poll:'))
      .map((n) => n.recipient)
      .sort();
  const registerAll = () =>
    Promise.all([voter, answerer, pool].map((o) => notices.register(o)));

  it('records the open polls silently on the first run, then invites only the roles a new poll asks, once', async () => {
    await registerAll();
    poll('1');
    await producePolls(now);
    expect(await invited()).toEqual([]);
    const fresh = poll('2');
    await Promise.all([producePolls(now), producePolls(now)]);
    await producePolls(now);
    expect(await invited()).toEqual(
      [noticeRecipient(voter), noticeRecipient(answerer)].sort(),
    );
    expect(await inbox()).toContainEqual({
      recipient: noticeRecipient(voter),
      dedupeKey: `new-poll:drep:${fresh}`,
    });
  });

  it('asks every role when the poll names none', async () => {
    await registerAll();
    await producePolls(now);
    poll('3', { eligible_roles: null });
    await producePolls(now);
    expect(await invited()).toEqual(
      [voter, answerer, pool].map(noticeRecipient).sort(),
    );
  });

  it('leaves action surveys, platform surveys, cancelled, invalid and closed polls to their own notices', async () => {
    await registerAll();
    await producePolls(now);
    poll('4', {
      linked_actions: [{ tx_hash: 'a'.repeat(64), index: 0, valid: true }],
    });
    poll('5', { owner: { kind: 0, hash: 'f'.repeat(56) } });
    poll('6', { cancellation: { tx: 'x' } });
    poll('7', { valid: false });
    poll('8', { end_epoch: 600 });
    await producePolls(now);
    expect(await invited()).toEqual([]);
    const receipts: { count: string }[] = await db.query(
      "SELECT count(*) FROM notification_action_receipt WHERE stage = 'poll' AND action_id <> ''",
    );
    expect(Number(receipts[0].count)).toBe(5);
  });

  it('asks again later about a poll the gateway has not indexed yet', async () => {
    await registerAll();
    await producePolls(now);
    const late = poll('9');
    const detail = reads.surveys.get(late) ?? {};
    reads.surveys.delete(late);
    await expect(producePolls(now)).rejects.toThrow(
      '1 held (poll not indexed yet: 1)',
    );
    expect(await invited()).toEqual([]);
    reads.surveys.set(late, detail);
    await producePolls(now);
    expect(await invited()).toHaveLength(2);
  });

  it('still invites to polls when the actions cannot be read, and fails the run', async () => {
    await registerAll();
    await producePolls(now);
    poll('c');
    const actions = vi
      .spyOn(gateway, 'openActions')
      .mockRejectedValue(new Error('offline'));
    await expect(producer.run(now)).rejects.toThrow(
      '1 held (Error: 1); done (actions: 0, polls: 1)',
    );
    actions.mockRestore();
    expect(await invited()).toHaveLength(2);
  });

  it('asks the gateway for publications only, newest first', async () => {
    await producePolls(now);
    expect(reads.pollQuery).toEqual({ order: 'desc', kind: 'poll_published' });
  });

  it('reads no poll feed unless the verified feed is switched on', async () => {
    await registerAll();
    poll('b');
    await withoutFeed.producePolls(now, new Held());
    expect(reads.pollFeed).toBe(0);
  });
});
