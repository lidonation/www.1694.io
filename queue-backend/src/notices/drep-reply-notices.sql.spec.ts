import { ConfigService } from '@nestjs/config';
import { DRep, Ed25519KeyHash } from '@emurgo/cardano-serialization-lib-nodejs';
import { bech32 } from 'bech32';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { DrepReplies1796425800000 } from '../../../backend/src/migrations/1796425800000-DrepReplies';
import { DRepReplyNotices1797400773000 } from '../../../backend/src/migrations/1797400773000-DRepReplyNotices';
import { chatTestDatabase } from '../../test/chat-database';
import type { GatewaySurveys } from '../action-surveys/shared/gateway-surveys';
import type { BlockfrostService } from '../blockfrost/blockfrost.service';
import type { ActionSurveyReads } from '../governance-core/action-surveys/action-survey-reads';
import type { GatewayActions } from '../governance-core/governance/gateway-actions';
import { NotificationPreferences } from '../governance-core/notifications/notification-preferences';
import { noticeRecipient } from '../governance-core/notifications/voting-center-notice.contract';
import { VotingCenterNotices } from '../governance-core/notifications/voting-center-notices';
import { chatChannelNames } from '../notifications/shared/chat-channels';
import {
  DRepReplyNotices,
  REPLY_RETRY_MS,
  REPLY_WINDOW_MS,
} from './drep-reply-notices';

const survey = {
  txHash: 'e'.repeat(64),
  index: 0,
  source: 'linked' as const,
  question: 0,
  options: { yes: 0, no: 1, abstain: 2 },
};
vi.mock('../governance-core/drep/gateway-drep-names', () => ({
  gatewayDrepNames: (_: unknown, ids: string[]) =>
    Promise.resolve(new Map(ids.map((id) => [id, 'Ada']))),
}));
vi.mock('../governance-core/governance-actions/action-summaries', () => ({
  readActionSummaries: (_: unknown, refs: string[]) =>
    Promise.resolve(
      new Map(
        refs.map((ref) => [
          ref,
          { title: 'Fund it', type: 'info', expirationEpoch: 615 },
        ]),
      ),
    ),
}));
vi.mock('../governance-core/action-surveys/action-survey.store', () => ({
  assignments: (actions: { anchor_pending: boolean }[]) =>
    actions.map((a) => ({ stakeholder: a.anchor_pending ? null : survey })),
}));

const { url, db, create, drop } = chatTestDatabase();
const test = it.skipIf(!url);
const notices = new VotingCenterNotices(
  db,
  new ConfigService({
    NOTIFICATION_SITE_ORIGIN: 'https://preview.1694.io',
    NOTIFICATION_TELEGRAM_BOT_TOKEN: 'unit-test-not-a-real-token',
  }),
);
const preferences = new NotificationPreferences(db);

const drepId = (c: string) =>
  DRep.new_key_hash(Ed25519KeyHash.from_hex(c.repeat(56)));
const author = drepId('c').to_bech32(true);
// The same DRep in the older CIP-105 form.
const authorCip105 = bech32.encode(
  'drep',
  bech32.toWords(Buffer.from('c'.repeat(56), 'hex')),
);
const delegator = (c: string) => ({
  role: 'delegator' as const,
  credential: bech32.encode(
    'stake_test',
    bech32.toWords(
      Buffer.concat([Buffer.from([0xe0]), Buffer.from(c.repeat(56), 'hex')]),
    ),
    1000,
  ),
});
const answered = delegator('1');
const alsoAnswered = delegator('2');
const silent = delegator('3');
const elsewhere = delegator('4');
const excluded = delegator('5');
const everyone = [answered, alsoAnswered, silent, elsewhere, excluded];
const action = `${'f'.repeat(64)}#0`;
const otherAction = `${'9'.repeat(64)}#1`;
const now = new Date('2026-12-24T12:00:00Z');
const minutesAgo = (minutes: number) =>
  new Date(now.getTime() - minutes * 60_000);

const state = {
  delegations: new Map<string, string>(),
  unreadable: new Set<string>(),
  pending: new Set<string>(),
  enabled: true,
  /** Runs while the job reads the answers. */
  meanwhile: undefined as (() => Promise<unknown>) | undefined,
};
const chain = {
  getStakeAddressInfo: vi.fn((address: string) =>
    state.unreadable.has(address)
      ? Promise.reject(new Error(`gateway down for ${address}`))
      : Promise.resolve({ drep_id: state.delegations.get(address) ?? null }),
  ),
} as unknown as BlockfrostService;
const worker = new DRepReplyNotices(
  db,
  chain,
  { point: () => Promise.resolve({ epoch: 610 }) } as unknown as GatewayActions,
  {
    open: (_: number, ref: string) =>
      Promise.resolve([{ anchor_pending: state.pending.has(ref) }]),
  } as unknown as ActionSurveyReads,
  {
    answers: async () => {
      await state.meanwhile?.();
      return {
        rows: ['1', '2', '4', '5'].map((c, i) => ({
          counted: c !== '5',
          credential: { kind: 0, hash: c.repeat(56) },
          answers: [{ tag: 1, question: 0, option: 1 }],
          slot: 10,
          tx_index: 0,
          response_index: i,
        })),
      };
    },
  } as unknown as GatewaySurveys,
  notices,
  { isEnabled: () => state.enabled },
);

/** A reply as the Voting Center stores it. */
const post = async (text = 'Thanks', at = minutesAgo(1), on = action) => {
  const id = randomUUID();
  await db.query(
    'INSERT INTO voting_center_drep_reply (id, author, action, text, created_at) VALUES ($1, $2, $3, $4, $5)',
    [id, author, on, text, at],
  );
  return id;
};
const inbox = (): Promise<
  {
    recipient: string;
    dedupeKey: string;
    title: string;
    message: string;
    visibleToDelegatorsOf: string;
    sourceResponseId: string;
  }[]
> =>
  db.query(
    'SELECT recipient, "dedupeKey", title, message, "visibleToDelegatorsOf", "sourceResponseId" FROM notification ORDER BY recipient, id',
  );
const chats = (): Promise<{ recipient: string; message: string }[]> =>
  db.query(
    'SELECT recipient, message FROM notification_telegram_job ORDER BY id',
  );
const pending = async () =>
  (
    await db.query<{ id: string }[]>(
      'SELECT id FROM voting_center_drep_reply WHERE delegators_done_at IS NULL',
    )
  ).map(({ id }) => id);
const recipientsOf = (rows: { recipient: string }[]) =>
  rows.map(({ recipient }) => recipient).sort();
const named = (...owners: ReturnType<typeof delegator>[]) =>
  owners.map((owner) => noticeRecipient(owner)).sort();

beforeAll(async () => {
  await create();
  if (!url) return;
  const runner = db.createQueryRunner();
  try {
    await new DrepReplies1796425800000().up(runner);
    await new DRepReplyNotices1797400773000().up(runner);
  } finally {
    await runner.release();
  }
});
afterAll(drop);
beforeEach(async () => {
  vi.clearAllMocks();
  Object.assign(state, {
    delegations: new Map([
      [answered.credential, author],
      [alsoAnswered.credential, authorCip105],
      [silent.credential, author],
      [elsewhere.credential, drepId('d').to_bech32(true)],
      [excluded.credential, author],
    ]),
    unreadable: new Set(),
    pending: new Set(),
    enabled: true,
    meanwhile: undefined,
  });
  if (!url) return;
  await db.query(
    'TRUNCATE notification, notification_preference, notification_recipient, notification_telegram_link, notification_telegram_job, voting_center_drep_reply CASCADE',
  );
  for (const [i, owner] of everyone.entries()) {
    await notices.register(owner);
    await db.query(
      'INSERT INTO notification_telegram_link (recipient, chat_id) VALUES ($1, $2)',
      [noticeRecipient(owner), String(i)],
    );
  }
});

test('tells only current delegators with a counted answer, in the inbox and on chat', async () => {
  const id = await post();
  expect(await worker.run(now)).toEqual({ replies: 1, late: 0 });
  const rows = await inbox();
  expect(recipientsOf(rows)).toEqual(named(answered, alsoAnswered));
  expect(
    rows.find(({ recipient }) => recipient === noticeRecipient(answered)),
  ).toMatchObject({
    dedupeKey: `reply:${id}`,
    title: 'Ada replied',
    message:
      'On “Fund it”: “Thanks”\n\n[Read the reply](/voting-center/record)',
    visibleToDelegatorsOf: author,
    sourceResponseId: `${'e'.repeat(64)}#0:10:0:0`,
  });
  const sent = await chats();
  expect(recipientsOf(sent)).toEqual(named(answered, alsoAnswered));
  expect(sent[0].message).toContain(
    'https://preview.1694.io/voting-center/record',
  );
  expect(await pending()).toEqual([]);
});

test('tells each reply once, also when two runs overlap', async () => {
  await post();
  await Promise.all([worker.run(now), worker.run(now)]);
  await worker.run(now);
  expect(await inbox()).toHaveLength(2);
  expect(await chats()).toHaveLength(2);
});

test('tells nobody about a reply removed while the job was reading the chain', async () => {
  await post();
  state.meanwhile = () => db.query('DELETE FROM voting_center_drep_reply');
  await worker.run(now);
  expect(await inbox()).toEqual([]);
  expect(await chats()).toEqual([]);
});

test('quotes the text as edited before the notice was written', async () => {
  await post('Before');
  state.meanwhile = () =>
    db.query("UPDATE voting_center_drep_reply SET text = 'After'");
  await worker.run(now);
  const [row] = await inbox();
  expect(row.message).toContain('“After”');
  expect(row.message).not.toContain('Before');
});

test('tells the others when one delegator cannot be read, and that one once later', async () => {
  const id = await post();
  state.unreadable.add(answered.credential);
  await expect(worker.run(now)).rejects.toThrow(
    '1 held (Error: 1); done (replies: 0, late: 0)',
  );
  expect(recipientsOf(await inbox())).toEqual(named(alsoAnswered));
  expect(await pending()).toEqual([id]);
  state.unreadable.clear();
  await worker.run(now);
  expect(recipientsOf(await inbox())).toEqual(named(answered, alsoAnswered));
  expect(await chats()).toHaveLength(2);
  expect(await pending()).toEqual([]);
});

test('reads the delegation of delegators who answered only', async () => {
  const id = await post();
  // Neither answered, so neither can hold the reply.
  state.unreadable.add(silent.credential).add(excluded.credential);
  expect(await worker.run(now)).toEqual({ replies: 1, late: 0 });
  expect(await pending()).not.toContain(id);
  expect(
    vi
      .mocked(chain.getStakeAddressInfo)
      .mock.calls.map(([address]) => address)
      .sort(),
  ).toEqual(
    [answered, alsoAnswered, elsewhere].map((d) => d.credential).sort(),
  );
});

test('reads no delegation while the only survey cannot be read', async () => {
  const id = await post();
  state.pending.add(action);
  await expect(worker.run(now)).rejects.toThrow(
    '1 held (survey not readable yet: 1); done (replies: 0, late: 0)',
  );
  expect(chain.getStakeAddressInfo).not.toHaveBeenCalled();
  expect(await pending()).toEqual([id]);
});

test('stops waiting for an unreadable delegator after the retry time', async () => {
  await post('Thanks', new Date(now.getTime() - REPLY_RETRY_MS - 1));
  state.unreadable.add(answered.credential);
  await expect(worker.run(now)).rejects.toThrow('done (replies: 1, late: 0)');
  expect(recipientsOf(await inbox())).toEqual(named(alsoAnswered));
  expect(await pending()).toEqual([]);
});

test('keeps every reply for the next run when nobody can be read', async () => {
  const id = await post('Thanks', new Date(now.getTime() - REPLY_RETRY_MS - 1));
  for (const { credential } of everyone) state.unreadable.add(credential);
  await expect(worker.run(now)).rejects.toThrow('gateway down');
  expect(await pending()).toEqual([id]);
});

test('holds a reply whose survey cannot be read yet without holding up another', async () => {
  const held = await post('Thanks', minutesAgo(2), otherAction);
  const told = await post();
  state.pending.add(otherAction);
  await expect(worker.run(now)).rejects.toThrow(
    '1 held (survey not readable yet: 1); done (replies: 1, late: 0)',
  );
  expect((await inbox()).map((row) => row.dedupeKey)).toEqual([
    `reply:${told}`,
    `reply:${told}`,
  ]);
  expect(await pending()).toEqual([held]);
});

test('never tells a reply older than the window', async () => {
  await post('Old', new Date(now.getTime() - REPLY_WINDOW_MS - 1));
  expect(await worker.run(now)).toEqual({ replies: 0, late: 1 });
  expect(await inbox()).toEqual([]);
  expect(await pending()).toEqual([]);
});

test('respects switched-off channels and the pause switch', async () => {
  await preferences.set(answered, 'drep-reply', 'telegram', false);
  for (const channel of ['site', ...chatChannelNames] as const)
    await preferences.set(alsoAnswered, 'drep-reply', channel, false);
  const id = await post();
  state.enabled = false;
  expect(await worker.process()).toEqual({
    skipped: 'notifications are switched off',
  });
  expect(await pending()).toEqual([id]);
  await worker.run(now);
  expect(recipientsOf(await inbox())).toEqual(named(answered));
  expect(await chats()).toEqual([]);
  expect(chain.getStakeAddressInfo).not.toHaveBeenCalledWith(
    alsoAnswered.credential,
  );
});
