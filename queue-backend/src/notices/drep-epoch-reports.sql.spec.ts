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
import type {
  GatewayAction,
  GatewayActions,
} from '../governance-core/governance/gateway-actions';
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
import { GovernanceActionNotices1797001101000 } from '../../../backend/src/migrations/1797001101000-GovernanceActionNotices';
import { DRepDelegationNotices1797001103000 } from '../../../backend/src/migrations/1797001103000-DRepDelegationNotices';
import { DRepEpochReports1797300785000 } from '../../../backend/src/migrations/1797300785000-DRepEpochReports';
import { chatChannelNames } from '../notifications/shared/chat-channels';
import { NotificationPreferences } from '../governance-core/notifications/notification-preferences';
import { noticeRecipient } from '../governance-core/notifications/voting-center-notice.contract';
import { VotingCenterNotices } from '../governance-core/notifications/voting-center-notices';
import { DRepEpochReports } from './drep-epoch-reports';

const url = process.env.ADDER_TEST_DATABASE_URL;
const schema = `test_drep_epoch_${randomUUID().replaceAll('-', '')}`;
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
const drepId = (c: string, cip129 = true) =>
  DRep.new_key_hash(Ed25519KeyHash.from_hex(c.repeat(56))).to_bech32(cip129);
const drep = { role: 'drep', credential: drepId('a') } as const;
// Signed in with the older ID form; the gateway answers with the newer one.
const legacy = { role: 'drep', credential: drepId('b', false) } as const;
const hash = (n: number) => n.toString(16).padStart(64, '0');
const now = new Date('2026-12-23T12:00:00Z');

/** The gateway's world: the open epoch, how far each source reaches, and its rows. */
const start = () => ({
  epoch: 610,
  /** Epoch the verified delegation history reaches into. */
  history: 610,
  /** Where a DRep's own history read ends, when that answer is behind. */
  lagging: null as number | null,
  /** Newest epoch with voting power on record. */
  power: 610,
  moves: [] as object[],
  votes: [] as [action: number, epoch: number][],
  unregistered: '',
  failFor: '',
  ranksFail: false,
  order: [drepId('a'), drepId('b')],
});
const gw = start();
const action = (n: number, expiration: number) =>
  ({
    id: `gov_action${n}`,
    tx_hash: hash(n),
    cert_index: 0,
    governance_type: 'info_action',
    submitted_epoch: 608,
    expiration,
    ratified_epoch: null,
    enacted_epoch: null,
    dropped_epoch: null,
    expired_epoch: null,
    submitted_at: null,
  }) as GatewayAction;
const actions = [action(1, 612), action(2, 614)];
const moved = (n: number, direction: 'arrived' | 'left', epoch: number) => ({
  direction,
  cause: 'delegation',
  stake_address: 'stake1uxa',
  previous_target: null,
  new_target: 'drep_always_abstain',
  lovelace: '200000000000',
  tx_hash: hash(n),
  cert_index: 0,
  epoch,
  slot: n,
  at: now.toISOString(),
});
const envelope = (data: unknown, extra: object = {}) => ({
  source: 'dbsync',
  epoch: gw.epoch,
  slot: 10_000,
  block_height: 1,
  updated_at: now.toISOString(),
  data,
  next_cursor: null,
  ...extra,
});
const read = vi.fn(async (route: string, query: Record<string, unknown>) => {
  const subject = `${route} ${JSON.stringify(query)}`;
  if (gw.failFor && subject.includes(gw.failFor))
    throw new GatewayGovernanceUnavailable(route, 503);
  if (route === 'drep-directory' && query.drep)
    return envelope(
      [{ drep_id: query.drep, registered: query.drep !== gw.unregistered }],
      { voting_power_epoch: gw.power },
    );
  if (route === 'drep-directory') {
    if (gw.ranksFail) throw new GatewayGovernanceUnavailable(route, 503);
    return envelope(
      gw.order.map((drep_id) => ({ drep_id, registered: true })),
      { snapshot: 's' },
    );
  }
  if (route.endsWith('/history'))
    return envelope(
      [609, 610, 611, 612]
        .filter((e) => e >= Number(query.from) && e <= Number(query.to))
        .map((e) => ({ epoch: e, amount: String((e - 600) * 1_000_000_000) })),
    );
  if (route === 'votes')
    return envelope(
      gw.votes.map(([n, epoch]) => ({
        proposal_tx_hash: hash(n),
        proposal_cert_index: 0,
        epoch,
        counted: true,
      })),
    );
  // The run's own check asks about an automatic option; every other read is a DRep's.
  const reached = route.includes('always_abstain')
    ? gw.history
    : (gw.lagging ?? gw.history);
  return envelope(gw.moves, {
    delegation_through_slot: 9_000,
    coverage: {
      through_slot: 9_000,
      through_epoch: reached,
      from_epoch: query.from_epoch,
      to_epoch: query.to_epoch,
      covered_to_epoch: reached - 1,
      complete: false,
    },
  });
});
const gateway = {
  point: () => Promise.resolve({ epoch: gw.epoch, updatedAt: '' }),
  listActions: () =>
    Promise.resolve({ actions, epoch: gw.epoch, updatedAt: '' }),
  openActions: () => Promise.resolve(actions),
  byIds: () =>
    Promise.resolve(new Map(actions.map((a) => [`${a.tx_hash}#0`, a]))),
  anchor: (a: GatewayAction) =>
    Promise.resolve({
      state: 'match',
      document: { body: { title: `Title ${Number(`0x${a.tx_hash}`)}` } },
    }),
} as unknown as GatewayActions;
/** A worker of its own: nothing but the database is shared between two. */
const worker = () =>
  new DRepEpochReports(
    db,
    { readGatewayGovernance: read } as unknown as BlockfrostService,
    gateway,
    notices,
    { isEnabled: () => true },
  );
const run = () => worker().run(now);

const inbox = (): Promise<
  { recipient: string; dedupeKey: string; title: string; message: string }[]
> =>
  db.query(
    'SELECT recipient, "dedupeKey", title, message FROM notification ORDER BY id',
  );
const jobs = (): Promise<{ message: string }[]> =>
  db.query('SELECT message FROM notification_telegram_job ORDER BY id');
const cursor = async (owner: typeof drep | typeof legacy = drep) =>
  (
    await db.query(
      'SELECT through_epoch AS epoch, rank FROM notification_drep_epoch_cursor WHERE drep_id = $1',
      [owner.credential],
    )
  )[0];
const register = (owner: typeof drep | typeof legacy) =>
  notices.register(owner);
/** Opens the next epoch with every source caught up. */
const settle = (epoch: number) =>
  Object.assign(gw, { epoch, history: epoch, power: epoch });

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
    await new DRepEpochReports1797300785000().up(runner);
  } finally {
    await runner.release();
  }
});
beforeEach(async () => {
  Object.assign(gw, start());
  read.mockClear();
  if (db.isInitialized)
    await db.query(
      'TRUNCATE notification, notification_preference, notification_recipient, notification_telegram_link, notification_telegram_job, notification_drep_epoch_cursor CASCADE',
    );
});
afterAll(async () => {
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

describe.skipIf(!url)('DRep epoch reports (real PostgreSQL)', () => {
  it('starts at the open epoch and says nothing about older ones', async () => {
    await register(drep);
    expect(await run()).toEqual({ reports: 0, waiting: 0 });
    expect(await inbox()).toEqual([]);
    expect(await cursor()).toEqual({ epoch: 609, rank: null });
    expect(read).not.toHaveBeenCalled();
  });

  it('reports a closed epoch once, with its figures and the actions waiting now', async () => {
    await register(drep);
    await run();
    settle(611);
    gw.moves = [moved(1, 'arrived', 610), moved(2, 'arrived', 610)];
    gw.votes = [[1, 610]];
    expect(await run()).toEqual({ reports: 1, waiting: 0 });
    const [notice, ...rest] = await inbox();
    expect(rest).toEqual([]);
    expect(notice).toMatchObject({
      recipient: noticeRecipient(drep),
      dedupeKey: 'epoch-report:610',
    });
    expect(notice.message.split('\n')).toEqual([
      'Your voting power after epoch 610 is ₳11k (+₳1k on epoch 609).',
      '',
      '- Delegators: +2 (2 joined, 0 left)',
      '- Largest delegation gained: ₳200k',
      '- Rank by voting power: 1',
      '- Votes: cast on 1 action in epoch 610. You have voted on 1 of the 2 actions open then (50%)',
      '- Open now: 2 actions, 1 waiting for your vote',
      `- 3 epochs left: [Title 2](/voting-center/actions/${hash(2)}%230)`,
      '',
      `[See your DRep page](/dreps/${drep.credential})`,
    ]);
    // A restarted worker resumes from the cursor.
    expect(await run()).toEqual({ reports: 0, waiting: 0 });
    expect(await inbox()).toHaveLength(1);
    expect(await cursor()).toEqual({ epoch: 610, rank: 1 });
  });

  it.each([
    ['the delegation history', { history: 610 }],
    ['the voting power', { power: 610 }],
  ])('waits until %s covers the closed epoch', async (_, late) => {
    await register(drep);
    await run();
    settle(611);
    Object.assign(gw, late);
    expect(await run()).toEqual({ reports: 0, waiting: 1 });
    expect(await inbox()).toEqual([]);
    settle(611);
    expect(await run()).toEqual({ reports: 1, waiting: 0 });
  });

  it("waits when a DRep's own history answer is behind the closed epoch's end", async () => {
    await register(drep);
    await run();
    settle(611);
    gw.lagging = 610;
    expect(await run()).toEqual({ reports: 0, waiting: 1 });
    expect(await inbox()).toEqual([]);
    gw.lagging = null;
    expect(await run()).toEqual({ reports: 1, waiting: 0 });
  });

  it('reports the epoch that is settled while the one after it is still waiting', async () => {
    await register(drep);
    await run();
    settle(612);
    gw.history = 611;
    await run();
    expect((await inbox()).map((row) => row.dedupeKey)).toEqual([
      'epoch-report:610',
    ]);
  });

  it('tells only the newest settled epoch after a gap, and compares ranks with the last report', async () => {
    await register(drep);
    await run();
    settle(611);
    await run();
    gw.order = [drepId('c'), drepId('a')];
    await db.query(
      'UPDATE notification_drep_epoch_cursor SET through_epoch = 605',
    );
    settle(612);
    await run();
    const [, latest, ...rest] = await inbox();
    expect(rest).toEqual([]);
    expect(latest.dedupeKey).toBe('epoch-report:611');
    expect(latest.message).toContain('Rank by voting power: 2 (down from 1)');
  });

  it('never sends twice when two workers run at once', async () => {
    await register(drep);
    await run();
    settle(611);
    const runs = await Promise.all([run(), run()]);
    expect(runs.map(({ reports }) => reports).sort()).toEqual([0, 1]);
    expect(await inbox()).toHaveLength(1);
  });

  it('holds only the DRep whose figures failed, and retries it', async () => {
    await register(drep);
    await register(legacy);
    await run();
    settle(611);
    gw.failFor = drepId('b');
    await expect(run()).rejects.toThrow(
      '1 held (status 503: 1); done (reports: 1, waiting: 0)',
    );
    expect(await cursor(legacy)).toEqual({ epoch: 609, rank: null });
    gw.failFor = '';
    expect(await run()).toEqual({ reports: 1, waiting: 0 });
    expect((await inbox()).map((row) => row.recipient)).toEqual([
      noticeRecipient(drep),
      noticeRecipient(legacy),
    ]);
  });

  it('still reports when the ranks cannot be read', async () => {
    await register(drep);
    await run();
    settle(611);
    gw.ranksFail = true;
    expect(await run()).toEqual({ reports: 1, waiting: 0 });
    expect((await inbox())[0].message).not.toContain('Rank');
  });

  it('moves past a DRep that is no longer registered without a report', async () => {
    await register(drep);
    await run();
    settle(611);
    gw.unregistered = drep.credential;
    expect(await run()).toEqual({ reports: 0, waiting: 0 });
    expect(await inbox()).toEqual([]);
    expect((await cursor()).epoch).toBe(610);
  });

  it('goes to each channel left on, and reads nothing for a DRep with all off', async () => {
    await register(drep);
    await db.query(
      'INSERT INTO notification_telegram_link (recipient, chat_id) VALUES ($1, $2)',
      [noticeRecipient(drep), '42'],
    );
    await run();
    await preferences.set(drep, 'epoch-report', 'site', false);
    settle(611);
    await run();
    expect(await inbox()).toEqual([]);
    const [job, ...rest] = await jobs();
    expect(rest).toEqual([]);
    expect(job.message).toContain('Your report for epoch 610');
    expect(job.message).toContain('https://preview.1694.io/voting-center/');

    await preferences.set(drep, 'epoch-report', 'site', true);
    await preferences.set(drep, 'epoch-report', 'telegram', false);
    settle(612);
    await run();
    expect(await inbox()).toHaveLength(1);
    // Switching Telegram off also cancelled the unsent report.
    expect(await jobs()).toEqual([]);

    for (const channel of ['site', ...chatChannelNames] as const)
      await preferences.set(drep, 'epoch-report', channel, false);
    settle(613);
    read.mockClear();
    await run();
    expect(read).not.toHaveBeenCalled();
    expect(await inbox()).toHaveLength(1);
  });
});
