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
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../action-surveys/shared/gateway-governance';
import type { GatewayActions } from '../governance-core/governance/gateway-actions';
import { VotingCenterNotices1796426000000 } from '../../../backend/src/migrations/1796426000000-VotingCenterNotices';
import { NotificationSubscriptions1797001006000 } from '../../../backend/src/migrations/1797001006000-NotificationSubscriptions';
import { AdderNotifications1797001007000 } from '../../../backend/src/migrations/1797001007000-AdderNotifications';
import { DelegatedDrepVoteNotices1797001104000 } from '../../../backend/src/migrations/1797001104000-DelegatedDrepVoteNotices';
import { NotificationPreferences1797001015000 } from '../../../backend/src/migrations/1797001015000-NotificationPreferences';
import { DiscordNotifications1797001016754 } from '../../../backend/src/migrations/1797001016754-DiscordNotifications';
import { SignalNotifications1797001107000 } from '../../../backend/src/migrations/1797001107000-SignalNotifications';
import { EmailNotifications1798092000000 } from '../../../backend/src/migrations/1798092000000-EmailNotifications';
import { PushNotifications1798100769000 } from '../../../backend/src/migrations/1798100769000-PushNotifications';
import { NotificationLanguage1797100001000 } from '../../../backend/src/migrations/1797100001000-NotificationLanguage';
import { chatChannelNames } from '../notifications/shared/chat-channels';
import { GovernanceActionNotices1797001101000 } from '../../../backend/src/migrations/1797001101000-GovernanceActionNotices';
import { DRepDelegationNotices1797001103000 } from '../../../backend/src/migrations/1797001103000-DRepDelegationNotices';
import { NotificationPreferences } from '../governance-core/notifications/notification-preferences';
import { noticeRecipient } from '../governance-core/notifications/voting-center-notice.contract';
import { VotingCenterNotices } from '../governance-core/notifications/voting-center-notices';
import { DRepDelegationNotices } from './drep-delegation-notices';

const url = process.env.ADDER_TEST_DATABASE_URL;
const schema = `test_drep_delegation_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const config = new ConfigService({
  NOTIFICATION_SITE_ORIGIN: 'https://preview.1694.io',
  NOTIFICATION_TELEGRAM_BOT_TOKEN: 'unit-test-not-a-real-token',
});
const notices = new VotingCenterNotices(db, config);
const preferences = new NotificationPreferences(db);
const drepId = (c: string) =>
  DRep.new_key_hash(Ed25519KeyHash.from_hex(c.repeat(56))).to_bech32(true);
const drep = { role: 'drep', credential: drepId('a') } as const;
const quiet = { role: 'drep', credential: drepId('b') } as const;
const hex = (n: number) => n.toString(16).padStart(64, '0');

/** The gateway's delegation history: `through` is the checkpoint slot, `rows` every movement so far. */
const gw = {
  epoch: 610,
  through: 1_000,
  rows: [] as Record<string, unknown>[],
  fail: false,
  failFor: '',
  /** Every page full with another page after it, so the walk hits its read bound. */
  endless: false,
  calls: [] as Record<string, unknown>[],
};
const move = (
  n: number,
  slot: number,
  direction: 'arrived' | 'left',
  lovelace: string | null,
) => ({
  direction,
  cause: 'delegation',
  stake_address: 'stake1uxa',
  previous_target: null,
  new_target: direction === 'arrived' ? drep.credential : 'drep_always_abstain',
  lovelace,
  tx_hash: hex(n),
  cert_index: 0,
  epoch: 610,
  slot,
  at: new Date(slot * 1000).toISOString(),
});
const chain = {
  readGatewayGovernance: vi.fn(
    (route: string, query: Record<string, unknown>) => {
      gw.calls.push(query);
      if (gw.fail || (gw.failFor && route.includes(gw.failFor)))
        return Promise.reject(
          new GatewayGovernanceUnavailable(
            'dreps/x/delegations',
            503,
            'index_incomplete',
          ),
        );
      if (gw.endless)
        return Promise.resolve({
          source: 'dbsync',
          epoch: gw.epoch,
          slot: gw.through + 10,
          block_height: 1,
          updated_at: '2026-12-19T00:00:00Z',
          data: Array.from({ length: 100 }, (_, i) =>
            move(
              gw.calls.length * 100 + i,
              gw.through - i,
              'arrived',
              '1000000',
            ),
          ),
          next_cursor: `page-${gw.calls.length}`,
          delegation_through_slot: gw.through,
          coverage: {
            through_slot: gw.through,
            through_epoch: gw.epoch,
            through_block_hash: hex(1),
            from_epoch: query.from_epoch,
            to_epoch: query.to_epoch,
            covered_to_epoch: query.to_epoch,
            complete: false,
          },
          epochs: null,
        });
      return Promise.resolve({
        source: 'dbsync',
        epoch: gw.epoch,
        slot: gw.through + 10,
        block_height: 1,
        updated_at: '2026-12-19T00:00:00Z',
        data: gw.rows
          .filter((row) => (row.slot as number) <= gw.through)
          .toSorted((a, b) => (b.slot as number) - (a.slot as number)),
        next_cursor: null,
        // Rows past the checkpoint are served but never attributed.
        delegation_through_slot: gw.through,
        coverage: {
          through_slot: gw.through,
          through_epoch: gw.epoch,
          through_block_hash: hex(1),
          from_epoch: query.from_epoch,
          to_epoch: query.to_epoch,
          covered_to_epoch: query.to_epoch,
          complete: false,
        },
        epochs: null,
      });
    },
  ),
} as unknown as BlockfrostService;
const gateway = {
  point: () => Promise.resolve({ epoch: gw.epoch, updatedAt: '' }),
} as unknown as GatewayActions;
const producer = new DRepDelegationNotices(db, chain, gateway, notices, {
  isEnabled: () => true,
});
const now = new Date('2026-12-19T12:00:00Z');

const inbox = (): Promise<
  { recipient: string; dedupeKey: string; title: string; message: string }[]
> =>
  db.query(
    'SELECT recipient, "dedupeKey", title, message FROM notification ORDER BY id',
  );
const cursor = async (owner = drep) =>
  (
    await db.query(
      'SELECT through_slot::int AS slot FROM notification_drep_delegation_cursor WHERE drep_id = $1',
      [owner.credential],
    )
  )[0]?.slot;
const register = (owner: typeof drep | typeof quiet) =>
  db.query(
    'INSERT INTO notification_recipient (recipient, role, credential) VALUES ($1, $2, $3)',
    [noticeRecipient(owner), owner.role, owner.credential],
  );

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
    await new SignalNotifications1797001107000().up(runner);
    await new EmailNotifications1798092000000().up(runner);
    await new PushNotifications1798100769000().up(runner);
    await new DRepDelegationNotices1797001103000().up(runner);
    await new NotificationLanguage1797100001000().up(runner);
  } finally {
    await runner.release();
  }
});
beforeEach(async () => {
  Object.assign(gw, {
    epoch: 610,
    through: 1_000,
    rows: [],
    fail: false,
    failFor: '',
    endless: false,
  });
  gw.calls = [];
  if (db.isInitialized)
    await db.query(
      'TRUNCATE notification, notification_preference, notification_recipient, notification_telegram_link, notification_telegram_job, notification_drep_delegation_cursor CASCADE',
    );
});
afterAll(async () => {
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

describe.skipIf(!url)('DRep delegation notices (real PostgreSQL)', () => {
  it('starts the cursor at the current checkpoint on the first run without notifying old movements', async () => {
    await register(drep);
    gw.rows = [move(1, 900, 'arrived', '5000000')];
    await producer.run(now);
    expect(await cursor()).toBe(1_000);
    expect(await inbox()).toEqual([]);
    expect(gw.calls[0]).toMatchObject({ from_epoch: 610, to_epoch: 610 });
  });

  it('batches the movements after the cursor into one notice, and never past the checkpoint', async () => {
    await register(drep);
    await producer.run(now);
    gw.rows = [
      move(1, 1_100, 'arrived', '100000000000'),
      move(2, 1_200, 'arrived', '20000000000'),
      move(3, 1_300, 'arrived', '1000000'),
      move(4, 1_400, 'left', '4000000000'),
      move(5, 1_600, 'left', '9000000'),
    ];
    gw.through = 1_500;
    await producer.run(now);
    const [notice, ...rest] = await inbox();
    expect(rest).toEqual([]);
    expect(notice).toMatchObject({
      recipient: noticeRecipient(drep),
      dedupeKey: 'drep-delegation:1000:1500',
      title: 'Delegators joined and left you',
    });
    expect(notice.message).toContain(
      '3 delegators joined with ₳120k, 1 delegator left with ₳4k in epoch 610.',
    );
    expect(notice.message).toContain(
      `/dreps/${drep.credential}/timeline?category=d&cursor=610`,
    );
    expect(await cursor()).toBe(1_500);
    // The departure past the old checkpoint arrives in the next batch, once.
    gw.through = 1_700;
    await producer.run(now);
    await producer.run(now);
    const all = await inbox();
    expect(all).toHaveLength(2);
    expect(all[1].message).toContain('1 delegator left with ₳9 in epoch 610.');
  });

  it('says an amount is unknown rather than counting it as zero', async () => {
    await register(drep);
    await producer.run(now);
    gw.rows = [
      move(1, 1_100, 'arrived', null),
      move(2, 1_200, 'arrived', '5000000'),
    ];
    gw.through = 1_300;
    await producer.run(now);
    const [notice] = await inbox();
    expect(notice.title).toBe('Delegators joined you');
    expect(notice.message).toContain(
      '2 delegators joined with an unknown amount',
    );
  });

  it('holds the cursor on 503 index_incomplete and sends the batch on the next run', async () => {
    await register(drep);
    await producer.run(now);
    gw.rows = [move(1, 1_100, 'arrived', '5000000')];
    gw.through = 1_200;
    gw.fail = true;
    await expect(producer.run(now)).rejects.toThrow(
      '1 held (status 503: 1); done (dreps: 0, notices: 0)',
    );
    expect(await cursor()).toBe(1_000);
    expect(await inbox()).toEqual([]);
    gw.fail = false;
    await producer.run(now);
    expect(await inbox()).toHaveLength(1);
    expect(await cursor()).toBe(1_200);
  });

  it('tells the other DReps when one cannot be read, then fails with the counts', async () => {
    await register(drep);
    await register(quiet);
    await producer.run(now);
    gw.rows = [move(1, 1_100, 'arrived', '5000000')];
    gw.through = 1_200;
    gw.failFor = quiet.credential;
    await expect(producer.run(now)).rejects.toThrow(
      '1 held (status 503: 1); done (dreps: 1, notices: 1)',
    );
    expect((await inbox()).map((row) => row.recipient)).toEqual([
      noticeRecipient(drep),
    ]);
    expect(await cursor(quiet)).toBe(1_000);
  });

  it('skips a batch too large to read whole instead of holding the cursor for good', async () => {
    await register(drep);
    await producer.run(now);
    gw.through = 9_000;
    gw.endless = true;
    await expect(producer.run(now)).rejects.toThrow('1 held');
    expect(await cursor()).toBe(9_000);
    expect(await inbox()).toEqual([]);
    gw.endless = false;
    gw.rows = [move(1, 9_100, 'left', '2000000')];
    gw.through = 9_200;
    await producer.run(now);
    const [notice] = await inbox();
    expect(notice.message).toContain('1 delegator left with ₳2 in epoch 610.');
  });

  it('advances quietly when nothing moved and skips a DRep that switched the event off everywhere', async () => {
    await register(drep);
    await register(quiet);
    for (const channel of ['site', ...chatChannelNames] as const)
      await preferences.set(quiet, 'drep-delegation', channel, false);
    await producer.run(now);
    expect(await cursor(quiet)).toBeUndefined();
    gw.through = 1_200;
    await producer.run(now);
    expect(await cursor()).toBe(1_200);
    expect(await inbox()).toEqual([]);
  });

  it('respects a channel switched off and still tells the inbox', async () => {
    await register(drep);
    await db.query(
      'INSERT INTO notification_telegram_link (recipient, chat_id) VALUES ($1, $2)',
      [noticeRecipient(drep), '42'],
    );
    await preferences.set(drep, 'drep-delegation', 'telegram', false);
    await producer.run(now);
    gw.rows = [move(1, 1_100, 'left', '5000000')];
    gw.through = 1_200;
    await producer.run(now);
    expect(await inbox()).toHaveLength(1);
    expect(await db.query('SELECT 1 FROM notification_telegram_job')).toEqual(
      [],
    );
  });

  it('never sends a batch twice when two runs race for the same cursor', async () => {
    await register(drep);
    await producer.run(now);
    gw.rows = [move(1, 1_100, 'arrived', '5000000')];
    gw.through = 1_200;
    const runs = await Promise.all([producer.run(now), producer.run(now)]);
    expect(runs.map((run) => run.notices).sort()).toEqual([0, 1]);
    expect(await inbox()).toHaveLength(1);
  });
});
