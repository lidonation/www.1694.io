import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { VotingCenterFees1796425300000 } from '../migrations/1796425300000-VotingCenterFees';
import { RoleVoteWalletWitness1797000001000 } from '../migrations/1797000001000-RoleVoteWalletWitness';
import { RoleVoteBatches1797000000000 } from '../migrations/1797000000000-RoleVoteBatches';
import { RoleVoteSigning1796426200000 } from '../migrations/1796426200000-RoleVoteSigning';
import { NotificationPreferences1797001015000 } from '../migrations/1797001015000-NotificationPreferences';
import { NotificationSubscriptions1797001006000 } from '../migrations/1797001006000-NotificationSubscriptions';
import { AdderNotifications1797001007000 } from '../migrations/1797001007000-AdderNotifications';
import { DelegatedDrepVoteNotices1797001104000 } from '../migrations/1797001104000-DelegatedDrepVoteNotices';
import { DiscordNotifications1797001016754 } from '../migrations/1797001016754-DiscordNotifications';
import { SignalNotifications1797001107000 } from '../migrations/1797001107000-SignalNotifications';
import { EmailNotifications1798092000000 } from '../migrations/1798092000000-EmailNotifications';
import { PushNotifications1798100769000 } from '../migrations/1798100769000-PushNotifications';
import { NotificationLanguage1797100001000 } from '../migrations/1797100001000-NotificationLanguage';
import { GovernanceActionNotices1797001101000 } from '../migrations/1797001101000-GovernanceActionNotices';
import { VotingCenterNotices1796426000000 } from '../migrations/1796426000000-VotingCenterNotices';
import { FeeStore } from '../voting-center-fees/fee-store';
import { INBOX_LIMIT, VotingCenterNotices } from './voting-center-notices';
import type { VotingCenterNoticeEvent } from './voting-center-notice.contract';

type InboxItem = { id: string; title: string; epoch: number | null };
const url =
  process.env.VOTING_FEE_TEST_DATABASE_URL ??
  process.env.TIMELINE_TEST_DATABASE_URL;
const schema = `test_notices_${randomUUID().replaceAll('-', '')}`;
const db = new DataSource({
  type: 'postgres',
  url,
  extra: { options: `-c search_path=${schema}` },
});
const notices = new VotingCenterNotices(db, new ConfigService());
const fees = new FeeStore(db, notices);
const at = new Date('2026-12-07T12:31:00Z');
const user = {
  role: 'delegator',
  credential: 'stake1',
  delegatedTo: 'drep1',
} as const;
const other = {
  role: 'delegator',
  credential: 'stake2',
  delegatedTo: 'drep1',
} as const;
const drep = { role: 'drep', credential: 'drep1' } as const;
const action = {
  id: `${'a'.repeat(64)}#0`,
  title: 'Action',
  type: 'Info Action',
  expiry: 612,
};
const answer = { choice: 'Yes', responseId: 'response1' } as const;
const items = (owner: typeof user | typeof other | typeof drep) =>
  notices.list(owner) as Promise<InboxItem[]>;

beforeAll(async () => {
  if (!url) return;
  await db.initialize();
  await db.query(`CREATE SCHEMA ${schema}`);
  const runner = db.createQueryRunner();
  try {
    await runner.query(`CREATE TABLE notification (
      id serial PRIMARY KEY, title varchar NOT NULL, message varchar NOT NULL,
      type varchar NOT NULL DEFAULT 'info', "createdAt" timestamp NOT NULL DEFAULT now(),
      "isRead" boolean NOT NULL DEFAULT false, "isArchived" boolean NOT NULL DEFAULT false,
      "deletedAt" timestamp, recipient varchar
    )`);
    await new VotingCenterFees1796425300000().up(runner);
    await new RoleVoteSigning1796426200000().up(runner);
    await new RoleVoteBatches1797000000000().up(runner);
    await new RoleVoteWalletWitness1797000001000().up(runner);
    await new VotingCenterNotices1796426000000().up(runner);
    await new NotificationPreferences1797001015000().up(runner);
    await new NotificationSubscriptions1797001006000().up(runner);
    await new AdderNotifications1797001007000().up(runner);
    await new DelegatedDrepVoteNotices1797001104000().up(runner);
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
afterAll(async () => {
  if (!db.isInitialized) return;
  await db.query(`DROP SCHEMA ${schema} CASCADE`);
  await db.destroy();
});

it.skipIf(!url)(
  'dedupes concurrent delivery per recipient and rolls back only unread chain notices',
  async () => {
    const vote: VotingCenterNoticeEvent = {
      kind: 'DRepVoteSeen',
      action,
      at,
      epoch: 612,
      txId: 'vote1',
      slot: 1,
      drepName: 'Ada',
      vote: 'No',
      delegators: [{ recipient: user, answer }, { recipient: other }],
    };
    await Promise.all([notices.accept(vote), notices.accept(vote)]);
    const [unread] = await items(user);
    const [read] = await items(other);
    expect(await items(user)).toHaveLength(1);
    expect(unread.epoch).toBe(612);
    await expect(notices.mark(user, read.id, true)).rejects.toMatchObject({
      status: 404,
    });
    await notices.mark(other, read.id, true);
    await notices.rollback({
      kind: 'ResponseRolledBack',
      responseId: answer.responseId,
    });
    expect(await items(user)).toEqual([]);
    await notices.accept({
      ...vote,
      txId: 'vote2',
      delegators: [{ recipient: user }, { recipient: other }],
    });
    await notices.rollback({
      kind: 'VoteRolledBack',
      txId: 'vote2',
      actionId: action.id,
    });
    expect(await items(user)).toEqual([]);
    await notices.rollback({
      kind: 'VoteRolledBack',
      txId: vote.txId,
      actionId: action.id,
    });
    expect(await items(other)).toMatchObject([{ id: read.id, isRead: true }]);
  },
);

it.skipIf(!url)(
  'does not expose private reply previews after changing delegations',
  async () => {
    await notices.accept({
      kind: 'DRepReplyPosted',
      replyId: 'reply1',
      drepId: 'drep1',
      drepName: 'Ada',
      text: 'Private reply',
      action,
      at,
      delegators: [{ recipient: user, answer }],
    });
    const reply = (await items(user)).find(
      (notice) => notice.title === 'Ada replied',
    );
    expect(reply).toBeDefined();
    const redelegated = { ...user, delegatedTo: 'drep2' };
    expect(await notices.list(redelegated)).not.toContainEqual(reply);
    await expect(
      notices.mark(redelegated, reply.id, true),
    ).rejects.toMatchObject({ status: 404 });
  },
);

it.skipIf(!url)(
  'delivers once at the tenth confirmed sponsorship despite concurrent status checks',
  async () => {
    const save = (hash: string, mode = 'sponsored', state = 'submitted') =>
      db.query(
        `INSERT INTO voting_center_fee_transaction
    (tx_hash, role, credential, mode, state, unsigned_tx, expires_slot, wallet_signers, fee_inputs)
    VALUES ($1, $2, $3, $4, $5, '', 100, '{}', '{}')`,
        [hash, drep.role, drep.credential, mode, state],
      );
    for (let i = 0; i < 8; i++)
      await save(`previous-${i}`, 'sponsored', 'confirmed');
    await save('wallet-paid', 'self-pay');
    await fees.confirm('wallet-paid', { at });
    await save('next');
    await fees.confirm('next', { at });
    expect(await items(drep)).toEqual([]);
    await save('tenth');
    await Promise.all(
      Array.from({ length: 5 }, () =>
        fees.confirm('tenth', { at, feeLovelace: '190000' }),
      ),
    );
    expect(await items(drep)).toEqual([
      expect.objectContaining({
        title: 'Your sponsored transactions are used up',
        epoch: null,
      }),
    ]);
    expect(await fees.find(drep, 'tenth')).toMatchObject({
      state: 'confirmed',
    });
  },
);

it.skipIf(!url)('caps the inbox at the newest notices', async () => {
  const owner = { role: 'drep', credential: 'drep-capped' } as const;
  await notices.accept({
    kind: 'GovActionIndexed',
    at,
    action,
    recipients: [owner],
  });
  for (let i = 0; i <= INBOX_LIMIT; i++)
    await notices.accept({
      kind: 'GovActionIndexed',
      at: new Date(at.getTime() + (i + 1) * 1000),
      action: { ...action, id: `${'b'.repeat(64)}#${i}` },
      recipients: [owner],
    });
  const inbox = (await notices.list(owner)) as InboxItem[];
  expect(inbox).toHaveLength(INBOX_LIMIT);
  expect(inbox.every(({ title }) => title === 'New action to vote on')).toBe(
    true,
  );
});
