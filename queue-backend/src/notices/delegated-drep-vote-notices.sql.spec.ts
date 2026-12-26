import { ConfigService } from '@nestjs/config';
import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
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
import type { ActionSurveyReads } from '../governance-core/action-surveys/action-survey-reads';
import type { GatewaySurveys } from '../action-surveys/shared/gateway-surveys';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { GatewayActions } from '../governance-core/governance/gateway-actions';
import { VotingCenterNotices1796426000000 } from '../../../backend/src/migrations/1796426000000-VotingCenterNotices';
import { NotificationSubscriptions1797001006000 } from '../../../backend/src/migrations/1797001006000-NotificationSubscriptions';
import { AdderNotifications1797001007000 } from '../../../backend/src/migrations/1797001007000-AdderNotifications';
import { NotificationPreferences1797001015000 } from '../../../backend/src/migrations/1797001015000-NotificationPreferences';
import { DiscordNotifications1797001016754 } from '../../../backend/src/migrations/1797001016754-DiscordNotifications';
import { SignalNotifications1797001107000 } from '../../../backend/src/migrations/1797001107000-SignalNotifications';
import { EmailNotifications1798092000000 } from '../../../backend/src/migrations/1798092000000-EmailNotifications';
import { PushNotifications1798100769000 } from '../../../backend/src/migrations/1798100769000-PushNotifications';
import { NotificationLanguage1797100001000 } from '../../../backend/src/migrations/1797100001000-NotificationLanguage';
import { chatChannelNames } from '../notifications/shared/chat-channels';
import { GovernanceActionNotices1797001101000 } from '../../../backend/src/migrations/1797001101000-GovernanceActionNotices';
import { DelegatedDrepVoteNotices1797001104000 } from '../../../backend/src/migrations/1797001104000-DelegatedDrepVoteNotices';
import { NotificationPreferences } from '../governance-core/notifications/notification-preferences';
import { noticeRecipient } from '../governance-core/notifications/voting-center-notice.contract';
import { VotingCenterNotices } from '../governance-core/notifications/voting-center-notices';
import {
  DELEGATED_VOTE_RETRY_MS,
  DelegatedDrepVoteNotices,
} from './delegated-drep-vote-notices';
import { rewardCredential } from './delegators';

const names = vi.hoisted(() => new Map<string, string | null>());
const summaries = vi.hoisted(
  () =>
    new Map<
      string,
      { title: string | null; type: string | null; expirationEpoch: number }
    >(),
);
vi.mock('../governance-core/drep/gateway-drep-names', () => ({
  gatewayDrepNames: (_chain: unknown, ids: string[]) =>
    Promise.resolve(new Map(ids.map((id) => [id, names.get(id) ?? null]))),
}));
vi.mock('../governance-core/governance-actions/action-summaries', () => ({
  readActionSummaries: (_gateway: unknown, refs: string[]) =>
    Promise.resolve(
      new Map(
        refs.flatMap((ref) => {
          const s = summaries.get(ref);
          return s ? [[ref, s] as const] : [];
        }),
      ),
    ),
}));
const survey = {
  txHash: 'e'.repeat(64),
  index: 0,
  source: 'linked' as const,
  question: 0,
  options: { yes: 0, no: 1, abstain: 2 },
};
vi.mock('../governance-core/action-surveys/action-survey.store', () => ({
  assignments: (actions: unknown[]) =>
    actions.map(() => ({ stakeholder: survey })),
}));

const url = process.env.ADDER_TEST_DATABASE_URL;
const schema = `test_delegated_vote_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const config = new ConfigService({
  NOTIFICATION_SITE_ORIGIN: 'https://preview.1694.io',
  NOTIFICATION_TELEGRAM_BOT_TOKEN: 'unit-test-not-a-real-token',
  IPFS_GATEWAY_URL: 'https://ipfs.example.test',
});
const notices = new VotingCenterNotices(db, config);
const preferences = new NotificationPreferences(db);
const enabled = { isEnabled: () => true };

const drepHash = 'c'.repeat(56);
const drep = DRep.new_key_hash(Ed25519KeyHash.from_hex(drepHash)).to_bech32(
  true,
);
const otherDrep = DRep.new_key_hash(
  Ed25519KeyHash.from_hex('d'.repeat(56)),
).to_bech32(true);
const stake = (c: string) =>
  bech32.encode(
    'stake_test',
    bech32.toWords(
      Buffer.concat([Buffer.from([0xe0]), Buffer.from(c.repeat(56), 'hex')]),
    ),
    1000,
  );
const delegator = (c: string) =>
  ({ role: 'delegator', credential: stake(c) }) as const;
const agrees = delegator('1');
const disagrees = delegator('2');
const silent = delegator('3');
const elsewhere = delegator('4');
const actionId = `${'f'.repeat(64)}#0`;
const voteTx = 'a'.repeat(64);
const rationaleCid = `Qm${'a'.repeat(44)}`;

const now = new Date('2026-12-19T12:00:00Z');
const state = {
  delegations: new Map<string, string | null>(),
  failDelegation: false,
  /** The one address whose delegation cannot be read. */
  unreadable: null as string | null,
  indexed: true,
  open: true,
  answers: [] as { c: string; option: number; slot: number }[],
};

const chain = {
  getStakeAddressInfo: vi.fn((address: string) =>
    state.failDelegation || address === state.unreadable
      ? Promise.reject(new Error('gateway down'))
      : Promise.resolve({ drep_id: state.delegations.get(address) ?? null }),
  ),
  readGatewayGovernance: vi.fn(() =>
    Promise.resolve({
      data: state.indexed
        ? [voteTx, '9'.repeat(64)].map((tx_hash) => ({
            tx_hash,
            anchor_url: `ipfs://${rationaleCid}`,
          }))
        : [],
    }),
  ),
} as unknown as BlockfrostService;
const gateway = {
  point: () => Promise.resolve({ epoch: 610, updatedAt: '' }),
} as unknown as GatewayActions;
const surveys = {
  open: () => Promise.resolve(state.open ? [{}] : []),
} as unknown as ActionSurveyReads;
const gatewaySurveys = {
  answers: () =>
    Promise.resolve({
      rows: state.answers.map((a, i) => ({
        counted: true,
        credential: { kind: 0, hash: a.c.repeat(56) },
        answers: [{ tag: 1, question: 0, option: a.option }],
        slot: a.slot,
        tx_index: 0,
        response_index: i,
      })),
    }),
} as unknown as GatewaySurveys;
const worker = new DelegatedDrepVoteNotices(
  db,
  chain,
  gateway,
  surveys,
  gatewaySurveys,
  notices,
  enabled,
);

/** A vote as the Adder webhook stores it. */
const deliver = ({
  tx = voteTx,
  vote = 'Yes',
  at = new Date(now.getTime() - 60_000),
  slot = 100,
}: { tx?: string; vote?: string; at?: Date; slot?: number } = {}) => {
  const block = 'b'.repeat(64);
  return db.query(
    `INSERT INTO notification_adder_vote (id, block_hash, slot, drep, action_id, vote, block_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
    [
      `${block}:${tx}:${drep}:${actionId}`,
      block,
      slot,
      drep,
      actionId,
      vote,
      at,
    ],
  );
};
const inbox = (): Promise<
  {
    recipient: string;
    dedupeKey: string;
    title: string;
    message: string;
    sourceResponseId: string | null;
  }[]
> =>
  db.query(
    'SELECT recipient, "dedupeKey", title, message, "sourceResponseId" FROM notification WHERE "dedupeKey" LIKE \'drep-vote:%\' ORDER BY recipient, id',
  );
const pending = async () =>
  (
    await db.query<{ n: number }[]>(
      'SELECT count(*)::int AS n FROM notification_adder_vote WHERE delegators_done_at IS NULL',
    )
  )[0].n;
const register = (owner: { role: string; credential: string }) =>
  db.query(
    'INSERT INTO notification_recipient (recipient, role, credential) VALUES ($1, $2, $3)',
    [noticeRecipient(owner as never), owner.role, owner.credential],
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
    await new NotificationLanguage1797100001000().up(runner);
  } finally {
    await runner.release();
  }
});
beforeEach(async () => {
  vi.clearAllMocks();
  Object.assign(state, {
    delegations: new Map([
      [agrees.credential, drep],
      [disagrees.credential, drep],
      [silent.credential, drep],
      [elsewhere.credential, otherDrep],
    ]),
    failDelegation: false,
    unreadable: null,
    indexed: true,
    open: true,
    answers: [
      { c: '1', option: 1, slot: 10 },
      // A later answer replaces the earlier one.
      { c: '1', option: 0, slot: 20 },
      { c: '2', option: 1, slot: 30 },
    ],
  });
  names.clear();
  names.set(drep, 'Ada');
  summaries.clear();
  summaries.set(actionId, {
    title: 'Fund the thing',
    type: 'treasury-withdrawal',
    expirationEpoch: 615,
  });
  if (!db.isInitialized) return;
  await db.query(
    'TRUNCATE notification, notification_preference, notification_recipient, notification_telegram_link, notification_telegram_job, notification_adder_delivery, notification_adder_vote CASCADE',
  );
  for (const owner of [agrees, disagrees, silent, elsewhere])
    await register(owner);
});
afterAll(async () => {
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

describe('rewardCredential', () => {
  it('reads key and script reward addresses and rejects anything else', () => {
    expect(rewardCredential(stake('1'))).toEqual({
      kind: 0,
      hash: '1'.repeat(56),
    });
    expect(rewardCredential(drep)).toBeNull();
    expect(rewardCredential('stake_test1fixture')).toBeNull();
  });
});

describe.skipIf(!url)('Delegated DRep vote notices (real PostgreSQL)', () => {
  it('tells only current delegators of the voting DRep, with or against their answer (R1-R3)', async () => {
    await deliver();
    await worker.run(now);
    const rows = await inbox();
    expect(rows.map((r) => r.recipient).sort()).toEqual(
      [agrees, disagrees, silent].map((o) => noticeRecipient(o)).sort(),
    );
    const of = (owner: { role: 'delegator'; credential: string }) =>
      rows.find((r) => r.recipient === noticeRecipient(owner));
    expect(of(agrees)).toMatchObject({
      dedupeKey: `drep-vote:${voteTx}:${actionId}`,
      title: 'Ada voted',
    });
    expect(of(agrees).message).toContain(
      'They voted Yes on “Fund the thing”, as you answered.',
    );
    expect(of(agrees).sourceResponseId).toMatch(/:20:0:1$/);
    expect(of(disagrees).title).toBe('Ada voted against your answer');
    expect(of(disagrees).message).toContain('You answered No.');
    expect(of(disagrees).message).toContain(
      `[Read their rationale](https://ipfs.example.test/ipfs/${rationaleCid})`,
    );
    expect(of(silent).title).toBe('Ada voted');
    expect(of(silent).message).toContain('They voted Yes on “Fund the thing”.');
    expect(of(silent).sourceResponseId).toBeNull();
    expect(await pending()).toBe(0);
  });

  it('falls back to the DRep ID and the action type when names are unknown (R3)', async () => {
    names.clear();
    summaries.set(actionId, {
      title: null,
      type: 'treasury-withdrawal',
      expirationEpoch: 615,
    });
    state.open = false;
    await deliver();
    await worker.run(now);
    const [row] = await inbox();
    expect(row.title).toBe(`${drep} voted`);
    expect(row.message).toContain('They voted Yes on “Treasury withdrawal”.');
  });

  it('sends one notice when a vote is delivered twice or the worker runs again (R4)', async () => {
    await deliver();
    await deliver();
    await Promise.all([worker.run(now), worker.run(now)]);
    await worker.run(now);
    expect(await inbox()).toHaveLength(3);
  });

  it('sends a new notice for a changed vote in a new transaction (R4)', async () => {
    await deliver();
    await worker.run(now);
    await deliver({ tx: '9'.repeat(64), vote: 'No', slot: 101 });
    await worker.run(now);
    const changed = (await inbox()).filter((r) =>
      r.dedupeKey.includes('9'.repeat(64)),
    );
    expect(changed).toHaveLength(3);
    expect(
      changed.find((r) => r.recipient === noticeRecipient(disagrees))?.title,
    ).toBe('Ada voted');
  });

  it('removes unread notices and unsent chat jobs when the vote is rolled back (R5)', async () => {
    await db.query(
      'INSERT INTO notification_telegram_link (recipient, chat_id) VALUES ($1, $2)',
      [noticeRecipient(silent), '42'],
    );
    await deliver();
    await worker.run(now);
    await db.query(
      `UPDATE notification SET "isRead" = true WHERE recipient = $1`,
      [noticeRecipient(agrees)],
    );
    expect(
      await db.query(
        `SELECT 1 FROM notification_telegram_job WHERE notice_key LIKE 'drep-vote:%'`,
      ),
    ).toHaveLength(1);
    await db.query('DELETE FROM notification_adder_vote');
    await db.transaction((tx) =>
      notices.rollback({ kind: 'VoteRolledBack', txId: voteTx, actionId }, tx),
    );
    const left = await inbox();
    expect(left.map((r) => r.recipient)).toEqual([noticeRecipient(agrees)]);
    expect(
      await db.query(
        `SELECT 1 FROM notification_telegram_job WHERE notice_key LIKE 'drep-vote:%'`,
      ),
    ).toEqual([]);
  });

  it('records a vote first seen more than 30 minutes after its block without notifying (R6)', async () => {
    await deliver({ at: new Date(now.getTime() - 31 * 60_000) });
    await worker.run(now);
    expect(await inbox()).toEqual([]);
    expect(await pending()).toBe(0);
    expect(chain.getStakeAddressInfo).not.toHaveBeenCalled();
  });

  it('holds the vote on a failed gateway read and sends once on the next run (R7)', async () => {
    await deliver();
    state.failDelegation = true;
    await expect(worker.run(now)).rejects.toThrow();
    expect(await inbox()).toEqual([]);
    expect(await pending()).toBe(1);
    state.failDelegation = false;
    state.indexed = false;
    // The rationale is needed and the gateway has not indexed the vote yet.
    await expect(worker.run(now)).rejects.toThrow(
      '1 held (vote not indexed yet: 1); done (votes: 0, late: 0)',
    );
    expect(await pending()).toBe(1);
    state.indexed = true;
    await worker.run(now);
    expect(await inbox()).toHaveLength(3);
    await worker.run(now);
    expect(await inbox()).toHaveLength(3);
    // Past the window a held vote is dropped, not notified late.
    await deliver({ tx: '8'.repeat(64), slot: 102 });
    state.failDelegation = true;
    await expect(worker.run(now)).rejects.toThrow();
    state.failDelegation = false;
    await worker.run(new Date(now.getTime() + 31 * 60_000));
    expect(await pending()).toBe(0);
    expect(await inbox()).toHaveLength(3);
  });

  it('tells the readable votes and fails with the count of the held ones', async () => {
    await deliver({ tx: '8'.repeat(64), slot: 99 });
    await deliver();
    await expect(worker.run(now)).rejects.toThrow(
      '1 held (vote not indexed yet: 1); done (votes: 1, late: 0)',
    );
    expect(await inbox()).toHaveLength(3);
    expect(await pending()).toBe(1);
  });

  it('tells the others when one delegator cannot be read, and tells that one once later', async () => {
    await deliver();
    state.unreadable = silent.credential;
    await expect(worker.run(now)).rejects.toThrow(
      '1 held (Error: 1); done (votes: 0, late: 0)',
    );
    expect((await inbox()).map((r) => r.recipient).sort()).toEqual(
      [agrees, disagrees].map((o) => noticeRecipient(o)).sort(),
    );
    expect(await pending()).toBe(1);
    state.unreadable = null;
    expect(await worker.run(now)).toEqual({ votes: 1, late: 0 });
    expect(await inbox()).toHaveLength(3);
    expect(await pending()).toBe(0);
  });

  it('stops waiting for an unreadable delegator, so older votes never block newer ones', async () => {
    await deliver();
    state.unreadable = silent.credential;
    const later = new Date(now.getTime() + DELEGATED_VOTE_RETRY_MS + 60_000);
    await expect(worker.run(later)).rejects.toThrow(
      '1 held (Error: 1); done (votes: 1, late: 0)',
    );
    expect(await inbox()).toHaveLength(2);
    expect(await pending()).toBe(0);
  });

  it('sends nothing for a vote rolled back while a delegator could not be read', async () => {
    await deliver();
    state.unreadable = silent.credential;
    vi.mocked(chain.readGatewayGovernance).mockImplementationOnce(async () => {
      await db.query('DELETE FROM notification_adder_vote');
      return { data: [{ tx_hash: voteTx, anchor_url: null }] } as never;
    });
    await expect(worker.run(now)).rejects.toThrow('1 held');
    expect(await inbox()).toEqual([]);
  });

  it('sends nothing for a vote rolled back while the the run was reading the gateway', async () => {
    await deliver();
    vi.mocked(chain.readGatewayGovernance).mockImplementationOnce(async () => {
      await db.query('DELETE FROM notification_adder_vote');
      return {
        data: [{ tx_hash: voteTx, anchor_url: null }],
      } as never;
    });
    await worker.run(now);
    expect(await pending()).toBe(0);
    expect(await inbox()).toEqual([]);
  });

  it('respects a channel switched off and skips delegators who switched it off everywhere', async () => {
    await db.query(
      'INSERT INTO notification_telegram_link (recipient, chat_id) VALUES ($1, $2), ($3, $4)',
      [noticeRecipient(agrees), '1', noticeRecipient(silent), '2'],
    );
    await preferences.set(agrees, 'delegated-drep-vote', 'telegram', false);
    for (const channel of ['site', ...chatChannelNames] as const)
      await preferences.set(silent, 'delegated-drep-vote', channel, false);
    await deliver();
    await worker.run(now);
    expect((await inbox()).map((r) => r.recipient).sort()).toEqual(
      [agrees, disagrees].map((o) => noticeRecipient(o)).sort(),
    );
    expect(
      await db.query(
        `SELECT 1 FROM notification_telegram_job WHERE notice_key LIKE 'drep-vote:%'`,
      ),
    ).toEqual([]);
    expect(chain.getStakeAddressInfo).not.toHaveBeenCalledWith(
      silent.credential,
    );
  });
});
