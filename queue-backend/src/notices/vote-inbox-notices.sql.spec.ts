import { HttpException } from '@nestjs/common';
import { bech32 } from 'bech32';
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
import { VotingCenterNotices1796426000000 } from '../../../backend/src/migrations/1796426000000-VotingCenterNotices';
import { EmailNotifications1798092000000 } from '../../../backend/src/migrations/1798092000000-EmailNotifications';
import { VoteNotificationKeys1797200811000 } from '../../../backend/src/migrations/1797200811000-VoteNotificationKeys';
import { GatewayGovernanceUnavailable } from '../action-surveys/shared/gateway-governance';
import type { GatewayAction } from '../governance-core/governance/gateway-actions';
import { NotificationCleanup } from './notification-cleanup';
import { VoteInboxNotices } from './vote-inbox-notices';

const hash = (c: string) => c.repeat(64).slice(0, 64);
const credential = (c: string) => c.repeat(56).slice(0, 56);
const drep = (c: string) =>
  bech32.encode(
    'drep',
    bech32.toWords(Buffer.from(`22${credential(c)}`, 'hex')),
    128,
  );
const NOW = Date.UTC(2026, 1, 6, 12);
const iso = (minutesAgo: number) =>
  new Date(NOW - minutesAgo * 60_000).toISOString().replace('.000', '');
const vote = (
  voter: string,
  target: string,
  minutesAgo: number,
  choice = 'yes',
) => ({
  tx_hash: String(minutesAgo).padStart(64, '0'),
  cert_index: 0,
  proposal_id: `gov_action1${target}`,
  proposal_tx_hash: hash(target),
  proposal_cert_index: 0,
  voter_role: 'drep',
  voter,
  voter_has_script: false,
  vote: choice,
  counted: true,
  epoch: 20,
  slot: 1_000_000 - minutesAgo,
  voted_at: iso(minutesAgo),
  anchor_url: null,
  anchor_hash: null,
  voting_power: '1',
  power_epoch: 20,
});
const envelope = (data: unknown[], next_cursor: string | null = null) => ({
  source: 'dbsync',
  epoch: 20,
  block_height: 1,
  slot: 1,
  updated_at: iso(1),
  data,
  next_cursor,
});
const action = (c: string): GatewayAction => ({
  id: `gov_action1${c}`,
  tx_hash: hash(c),
  cert_index: 0,
  governance_type: 'info_action',
  status: 'voting_open',
  deposit: '1',
  return_address: null,
  submitted_epoch: 1,
  submitted_at: null,
  expiration: 25,
  ratified_epoch: null,
  enacted_epoch: null,
  dropped_epoch: null,
  expired_epoch: null,
  anchor_url: 'https://example.org/a.json',
  anchor_hash: hash('f'),
});

const url = process.env.ADDER_TEST_DATABASE_URL;
const schema = `test_vote_inbox_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});

const now = new Date(NOW);
const ago = (minutes: number) => new Date(NOW - minutes * 60_000);
const DAY = 24 * 60;

/** Delegators 1 (of DRep a) and 2 (of b), DRep a itself (3), and an idle delegator (4). */
const signers = [
  { id: 1, stakeKey: 'stake_test1alice', voterId: null, seen: 0 },
  { id: 2, stakeKey: 'stake_test1bob', voterId: null, seen: 0 },
  { id: 3, stakeKey: 'stake_test1dave', voterId: drep('a'), seen: 0 },
  { id: 4, stakeKey: 'stake_test1idle', voterId: null, seen: 30 * DAY },
];
const delegations: Record<string, string | null> = {
  stake_test1alice: drep('a'),
  stake_test1bob: drep('b'),
  stake_test1dave: drep('a'),
  stake_test1idle: drep('a'),
};

function fixture(pages: Record<string, unknown> | Error) {
  const chain = {
    readGatewayGovernance: vi.fn(
      (_route: string, query: Record<string, string>) =>
        pages instanceof Error
          ? Promise.reject(pages)
          : Promise.resolve(pages[query.after ?? '']),
    ),
    getStakeAddressInfo: vi.fn((address: string) =>
      Promise.resolve({ drep_id: delegations[address] }),
    ),
  };
  const actions = [action('c'), action('d')];
  const gateway = {
    byIds: vi.fn((refs: readonly string[]) =>
      Promise.resolve(
        new Map(
          actions
            .map((a) => [`${a.tx_hash}#${a.cert_index}`, a] as const)
            .filter(([ref]) => refs.includes(ref)),
        ),
      ),
    ),
    anchor: vi.fn((a: GatewayAction) =>
      Promise.resolve({
        state: 'match',
        document: { body: { title: `Title ${a.id.slice(-1)}` } },
      }),
    ),
  };
  const job = new VoteInboxNotices(db, chain as never, gateway as never);
  return { job, chain, gateway };
}

type Row = {
  recipient: string;
  title: string;
  message: string;
  voteKey: string;
};
const inbox = (): Promise<Row[]> =>
  db.query(
    'SELECT recipient, title, message, "voteKey" FROM notification ORDER BY recipient, id',
  );
const recipients = async () => (await inbox()).map((row) => row.recipient);
const watermark = async () =>
  (
    await db.query<{ through: Date }[]>(
      'SELECT through FROM notification_vote_watermark',
    )
  )[0]?.through;
const setWatermark = (minutesAgo: number) =>
  db.query(
    `INSERT INTO notification_vote_watermark (through) VALUES ($1)
    ON CONFLICT (id) DO UPDATE SET through = excluded.through`,
    [ago(minutesAgo)],
  );

/** The insert a backend pod of the previous release makes, one row at a time. */
const oldInsert = (recipient: number, at: string, kind = 'proposalVote') =>
  db.query(
    `INSERT INTO notification (recipient, title, message, content, "createdAt")
    VALUES ($1, 'Proposal Vote', 'old', $2, $3::timestamp)`,
    [recipient, JSON.stringify({ kind }), at],
  );
const migration = new VoteNotificationKeys1797200811000();
const migrate = async (direction: 'up' | 'down') => {
  const runner = db.createQueryRunner();
  try {
    await migration[direction](runner);
  } finally {
    await runner.release();
  }
};

beforeAll(async () => {
  if (!url) return;
  await db.initialize();
  await db.query(`CREATE SCHEMA ${schema}`);
  await db.query(`
    CREATE TYPE notification_type_enum AS ENUM ('info', 'warning', 'error');
    CREATE TABLE notification (id serial PRIMARY KEY, recipient character varying,
      title text NOT NULL, message text NOT NULL,
      type notification_type_enum NOT NULL DEFAULT 'info',
      "createdAt" timestamp NOT NULL DEFAULT now(), "isRead" boolean NOT NULL DEFAULT false,
      "isArchived" boolean NOT NULL DEFAULT false, "deletedAt" timestamp, content jsonb);
    CREATE TABLE synctime (id serial PRIMARY KEY, "lastSyncTime" character varying);
    CREATE TABLE signature (id serial PRIMARY KEY, "stakeKey" character varying,
      "voterId" character varying, "lastSignedIn" timestamp);
  `);
  const runner = db.createQueryRunner();
  try {
    await new VotingCenterNotices1796426000000().up(runner);
    await runner.query(
      'CREATE TABLE notification_adder_vote (id text PRIMARY KEY)',
    );
    await new EmailNotifications1798092000000().up(runner);
  } finally {
    await runner.release();
  }
  await migrate('up');
  for (const { id, stakeKey, voterId, seen } of signers)
    await db.query(
      'INSERT INTO signature (id, "stakeKey", "voterId", "lastSignedIn") VALUES ($1, $2, $3, $4)',
      [id, stakeKey, voterId, ago(seen)],
    );
});
beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  if (!db.isInitialized) return;
  await db.query('TRUNCATE notification, notification_vote_watermark');
  await setWatermark(60);
});
afterAll(async () => {
  vi.useRealTimers();
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

describe.skipIf(!url)('hourly vote notifications (real PostgreSQL)', () => {
  it('notifies active delegators of new votes by their DRep, with the action title', async () => {
    const { job, chain } = fixture({
      '': envelope(
        [vote(drep('a'), 'c', 5, 'no'), vote(drep('b'), 'd', 10)],
        'c1',
      ),
      c1: envelope([vote(drep('a'), 'd', 90)], 'c2'),
    });
    await expect(job.run(now)).resolves.toEqual({ votes: 2, notices: 2 });
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(2);
    expect(chain.readGatewayGovernance).toHaveBeenCalledWith('votes', {
      voter_role: 'drep',
      order: 'desc',
      limit: 100,
    });
    // The idle signer is never looked up, and the DRep is not told of its own vote.
    expect(chain.getStakeAddressInfo).not.toHaveBeenCalledWith(
      'stake_test1idle',
    );
    expect(await recipients()).toEqual(['1', '2']);
    const [alice] = await inbox();
    expect(alice.title).toBe('Proposal Vote');
    expect(alice.message).toContain('voted No on');
    expect(alice.message).toContain('Title c');
    expect(alice.message).toContain(`/dreps/${drep('a')}`);
    // The newest vote read, not the gateway's sync time: a block indexed later can be older.
    expect(await watermark()).toEqual(ago(5));
  });

  it('writes nothing when it stops halfway, and each notice once on the next run', async () => {
    const { job } = fixture({
      '': envelope([vote(drep('a'), 'c', 5), vote(drep('b'), 'd', 10)]),
    });
    await db.query(
      `ALTER TABLE notification ADD CONSTRAINT stop_halfway CHECK (recipient <> '2')`,
    );
    try {
      await expect(job.run(now)).rejects.toThrow();
    } finally {
      await db.query('ALTER TABLE notification DROP CONSTRAINT stop_halfway');
    }
    expect(await inbox()).toEqual([]);
    expect(await watermark()).toEqual(ago(60));
    await job.run(now);
    expect(await recipients()).toEqual(['1', '2']);
  });

  it('notifies once per vote and recipient when runs overlap or read a vote again', async () => {
    const pages = {
      '': envelope([vote(drep('a'), 'c', 5), vote(drep('b'), 'd', 10)]),
    };
    await Promise.all([
      fixture(pages).job.run(now),
      fixture(pages).job.run(now),
    ]);
    expect(await recipients()).toEqual(['1', '2']);
    await setWatermark(60);
    await expect(fixture(pages).job.run(now)).resolves.toEqual({
      votes: 2,
      notices: 0,
    });
    expect(await recipients()).toEqual(['1', '2']);
  });

  it('never moves the watermark back when an older run finishes last', async () => {
    await setWatermark(3);
    const { job } = fixture({ '': envelope([vote(drep('a'), 'c', 5)]) });
    await job.run(now);
    expect(await watermark()).toEqual(ago(3));
  });

  it('tells the others when a delegation cannot be read, then fails and catches up', async () => {
    const { job, chain } = fixture({
      '': envelope([vote(drep('a'), 'c', 5), vote(drep('b'), 'd', 10)]),
    });
    chain.getStakeAddressInfo.mockRejectedValueOnce(
      new Error('offline for stake_test1alice'),
    );
    const failed = await job.process().catch((error: Error) => error.message);
    expect(failed).toMatch(/^1 held \(.*\); done \(votes: 2, notices: 1\)$/);
    expect(failed).not.toContain('stake_test1');
    expect(await recipients()).toEqual(['2']);
    expect(await watermark()).toEqual(ago(60));
    await job.process();
    expect(await recipients()).toEqual(['1', '2']);
    expect(await watermark()).toEqual(ago(5));
  });

  it('treats a stake address the provider rejects as undelegated', async () => {
    const { job, chain } = fixture({
      '': envelope([vote(drep('b'), 'c', 5)]),
    });
    chain.getStakeAddressInfo.mockRejectedValueOnce(
      new HttpException('Invalid address', 400),
    );
    await job.run(now);
    expect(await recipients()).toEqual(['2']);
    expect(await watermark()).toEqual(ago(5));
  });

  it('fails on a gateway outage and leaves everything for the next run', async () => {
    const { job } = fixture(new GatewayGovernanceUnavailable('votes', 503));
    await expect(job.process()).rejects.toThrow('503');
    expect(await inbox()).toEqual([]);
    expect(await watermark()).toEqual(ago(60));
    await fixture({ '': envelope([vote(drep('a'), 'c', 5)]) }).job.process();
    expect(await recipients()).toEqual(['1']);
  });

  it('finishes the readable votes and fails with the count of malformed ones', async () => {
    const { job } = fixture({
      '': envelope([
        { ...vote(drep('b'), 'd', 3), proposal_cert_index: '0' },
        vote(drep('a'), 'c', 5, 'no'),
        vote(drep('a'), 'd', 90),
        // Older than the last run: already reported then.
        { ...vote(drep('b'), 'd', 95), proposal_cert_index: '0' },
      ]),
    });
    await expect(job.run(now)).rejects.toThrow(/^1 held .*notices: 1\)$/);
    expect(await recipients()).toEqual(['1']);
    expect(await watermark()).toEqual(ago(5));
  });

  it('fails on a wholly unreadable page instead of walking the history past it', async () => {
    const { job, chain } = fixture({
      '': envelope(
        [{ ...vote(drep('a'), 'c', 5), voted_at: 'yesterday' }],
        'older',
      ),
      older: envelope([vote(drep('a'), 'd', 6)]),
    });
    await expect(job.run(now)).rejects.toThrow('unreadable');
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
    expect(await inbox()).toEqual([]);
    expect(await watermark()).toEqual(ago(60));
  });

  it('fails on a repeated gateway cursor and writes nothing', async () => {
    const { job } = fixture({
      '': envelope([vote(drep('a'), 'c', 5)], 'loop'),
      loop: envelope([vote(drep('a'), 'd', 10)], 'loop'),
    });
    await expect(job.run(now)).rejects.toThrow('repeated vote cursor');
    expect(await inbox()).toEqual([]);
    expect(await watermark()).toEqual(ago(60));
  });

  it('reads the whole backlog, however many pages it takes', async () => {
    const pages = Object.fromEntries(
      Array.from({ length: 51 }, (_, i) => [
        i === 0 ? '' : `page${i}`,
        envelope([vote(drep('a'), 'c', i + 1)], i < 50 ? `page${i + 1}` : null),
      ]),
    );
    const { job } = fixture(pages);
    await expect(job.run(now)).resolves.toEqual({ votes: 51, notices: 51 });
  });

  it('succeeds with nothing to do when no DRep voted since the last run', async () => {
    const { job, chain } = fixture({
      '': envelope([vote(drep('a'), 'c', 120)], 'c1'),
    });
    await expect(job.process()).resolves.toEqual({ votes: 0, notices: 0 });
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
    expect(chain.getStakeAddressInfo).not.toHaveBeenCalled();
    expect(await watermark()).toEqual(ago(60));
  });

  it('starts from the last hour on a first run', async () => {
    await db.query('TRUNCATE notification_vote_watermark');
    const { job, chain } = fixture({
      '': envelope([vote(drep('a'), 'c', 30), vote(drep('a'), 'd', 200)], 'c1'),
    });
    await job.run(now);
    expect(chain.readGatewayGovernance).toHaveBeenCalledTimes(1);
    expect(await recipients()).toEqual(['1']);
  });

  it('keeps the plain message when the action title is unknown', async () => {
    const { job, gateway } = fixture({
      '': envelope([vote(drep('a'), 'c', 5)]),
    });
    gateway.byIds.mockRejectedValue(new Error('offline'));
    await job.run(now);
    expect((await inbox())[0].message).toContain('on this [proposal]');
  });
});

describe.skipIf(!url)('moving the hourly job (real PostgreSQL)', () => {
  it('refuses a vote notice from a pod of the previous release, but not its other notices', async () => {
    await expect(oldInsert(1, '2026-02-06T11:55:00')).rejects.toThrow(
      'ck_notification_vote_key',
    );
    await fixture({ '': envelope([vote(drep('a'), 'c', 5)]) }).job.run(now);
    expect(await recipients()).toEqual(['1']);
    await oldInsert(1, '2026-02-06T11:55:00', 'noteReaction');
    expect(await inbox()).toHaveLength(2);
  });

  it('takes over the watermark and drops only what an unfinished run left behind', async () => {
    await migrate('down');
    try {
      await db.query('TRUNCATE synctime');
      await db.query(`INSERT INTO synctime ("lastSyncTime") VALUES ($1)`, [
        ago(60).toISOString(),
      ]);
      await oldInsert(1, '2026-02-06T10:30:00');
      await oldInsert(1, '2026-02-06T11:55:00');
      await oldInsert(1, '2026-02-06T11:55:00', 'noteReaction');
    } finally {
      await migrate('up');
    }
    expect(await watermark()).toEqual(ago(60));
    expect(await inbox()).toEqual([
      expect.objectContaining({
        voteKey: expect.stringMatching(/^before-keys:/),
      }),
      expect.objectContaining({ voteKey: null }),
    ]);
    // The new job writes the dropped notice again, once.
    await fixture({ '': envelope([vote(drep('a'), 'c', 5)]) }).job.run(now);
    expect(await inbox()).toHaveLength(3);
  });

  it('starts fresh from an empty or unreadable old watermark', async () => {
    await migrate('down');
    try {
      await db.query('TRUNCATE synctime');
      await db.query(`INSERT INTO synctime ("lastSyncTime") VALUES ('never')`);
    } finally {
      await migrate('up');
    }
    expect(await watermark()).toBeUndefined();
  });
});

describe.skipIf(!url)('notification clean-up (real PostgreSQL)', () => {
  it('removes signer notifications older than 90 days and keeps Voting Center ones', async () => {
    const add = (days: number, dedupeKey: string | null) =>
      db.query(
        `INSERT INTO notification (recipient, title, message, "createdAt", "dedupeKey")
        VALUES ('1', $1, 'm', $2, $3)`,
        [`${days} days`, ago(days * DAY), dedupeKey],
      );
    await add(91, null);
    await add(89, null);
    await add(91, 'drep-vote:kept');
    await expect(new NotificationCleanup(db).run(now)).resolves.toEqual({
      removed: 1,
      addresses: 0,
    });
    expect((await inbox()).map((row) => row.title)).toEqual([
      '89 days',
      '91 days',
    ]);
  });

  it('forgets addresses nobody confirmed in time, and nothing else', async () => {
    await db.query(`INSERT INTO notification_email_link
        (recipient, address, unsubscribe_id, pending_address, pending_unsubscribe_id, token_hash, expires_at)
      VALUES
        ('expired', NULL, NULL, 'stranger@example.test', gen_random_uuid(), 'h1', now() - interval '1 minute'),
        ('changing', 'old@example.test', gen_random_uuid(), 'typo@example.test', gen_random_uuid(), 'h2', now() - interval '1 minute'),
        ('waiting', NULL, NULL, 'new@example.test', gen_random_uuid(), 'h3', now() + interval '1 hour')`);
    await expect(new NotificationCleanup(db).run(now)).resolves.toMatchObject({
      addresses: 2,
    });
    expect(
      await db.query(
        'SELECT recipient, address, pending_address, token_hash FROM notification_email_link ORDER BY recipient',
      ),
    ).toEqual([
      {
        recipient: 'changing',
        address: 'old@example.test',
        pending_address: null,
        token_hash: null,
      },
      {
        recipient: 'waiting',
        address: null,
        pending_address: 'new@example.test',
        token_hash: 'h3',
      },
    ]);
  });
});
