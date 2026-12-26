import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
import { ipfsGatewayRoot } from '../../action-surveys/shared/ipfs-gateway';
import { SPONSORED_LIMIT } from '../voting-center-fees/fees.contract';
import { preferenceEventOf } from './notification-preferences';
import { preferenceAllows } from '../../notifications/shared/preference-allows';
import {
  CHAT_CHANNELS,
  type ChatChannel,
} from '../../notifications/shared/chat-channels';
import { chatNotice } from '../../notifications/shared/chat-text';
import { discordConfig } from './discord';
import { emailConfig } from '../../notifications/shared/email';
import { signalConfig } from '../../notifications/shared/signal';
import { pushConfig } from '../../notifications/shared/web-push';
import {
  plain,
  renderNotice,
  type NoticeContent,
  type NoticeLine,
} from '../../notifications/shared/notice-content';
import { siteOrigin } from '../../notifications/shared/site-origin';
import { noticeRecipient } from './voting-center-notice.contract';
import type {
  Action,
  DelegationTally,
  EpochReport,
  NoticeRollback,
  VotingCenterNoticeEvent,
} from './voting-center-notice.contract';

const center = '/voting-center';
const record = `${center}/record`;
const validActionId = (id: string) => /^[a-f0-9]{64}#\d+$/.test(id);
const actionLink = (id: string) =>
  validActionId(id) ? `${center}/actions/${encodeURIComponent(id)}` : center;
const liveAction = (id: string) =>
  validActionId(id) ? `${center}#${encodeURIComponent(id)}` : center;
const reminderLink = ({ role }: GovernanceIdentity, id: string) =>
  role === 'drep' ? actionLink(id) : liveAction(id);
const voteKey = (txId: string, actionId: string) =>
  `drep-vote:${txId}:${actionId}`;
const replyKey = (replyId: string) => `reply:${replyId}`;

/** The rows an undone event wrote: in the inbox by `column`, in the chat queues by `job`. */
function rollbackTarget(event: NoticeRollback) {
  switch (event.kind) {
    case 'VoteRolledBack':
      return {
        column: '"dedupeKey"',
        job: 'notice_key',
        value: voteKey(event.txId, event.actionId),
      };
    case 'ReplyRemoved':
      return {
        column: '"dedupeKey"',
        job: 'notice_key',
        value: replyKey(event.replyId),
      };
    case 'ResponseRolledBack':
      return {
        column: '"sourceResponseId"',
        job: 'source_response_id',
        value: event.responseId,
      };
  }
}

function rationaleLink(anchor?: string, gateway?: string) {
  const cid = anchor?.match(
    /^ipfs:\/\/(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,100})$/,
  )?.[1];
  if (!cid || !gateway || /[()<>\\]/.test(gateway)) return undefined;
  try {
    const base = new URL(gateway);
    if (
      base.protocol === 'https:' &&
      !base.username &&
      !base.password &&
      !base.search &&
      !base.hash
    )
      return `${ipfsGatewayRoot(base)}/${cid}`;
  } catch {
    return undefined;
  }
  return undefined;
}

function ada(lovelace?: string) {
  if (!lovelace || !/^\d{1,20}$/.test(lovelace)) return undefined;
  const amount = BigInt(lovelace);
  const fraction = String(amount % 1_000_000n)
    .padStart(6, '0')
    .replace(/0+$/, '');
  return `${amount / 1_000_000n}${fraction ? `.${fraction}` : ''}`;
}

/** ₳ in short form for a sentence: ₳120k, ₳1.5M, ₳950. Rounded down, so never overstated. */
export function compactAda(lovelace: string) {
  const ada = BigInt(lovelace) / 1_000_000n;
  const units: [bigint, string][] = [
    [1_000_000_000n, 'B'],
    [1_000_000n, 'M'],
    [1_000n, 'k'],
  ];
  for (const [size, suffix] of units) {
    if (ada < size) continue;
    const tenths = (ada * 10n) / size;
    const whole = tenths / 10n;
    const fraction = whole < 100n ? tenths % 10n : 0n;
    return `₳${whole}${fraction ? `.${fraction}` : ''}${suffix}`;
  }
  if (ada === 0n && lovelace !== '0') return '₳<1';
  return `₳${ada}`;
}

function signed(difference: bigint, text: (size: bigint) => string) {
  if (difference === 0n) return '0';
  return difference > 0n ? `+${text(difference)}` : `−${text(-difference)}`;
}
/** A change in ₳ with its sign: +₳1.5M, −₳950, or 0. */
export const signedAda = (difference: bigint) =>
  signed(difference, (size) => compactAda(size.toString()));

// Untrusted metadata is bounded so a chat message stays within Discord's 2,000 characters.
const TITLE_LIMIT = 200;
const NAME_LIMIT = 80;
const SNIPPET_LIMIT = 120;
// A list holds several titles, so each is shorter, and the inbox stores this many.
const LISTED_TITLE_LIMIT = 100;
const LISTED_ACTIONS = 10;
const clip = (value: string, limit: number) => {
  const characters = Array.from(plain(value));
  return characters.length > limit
    ? `${characters.slice(0, limit).join('')}…`
    : characters.join('');
};

function powerTrend(change: string | null) {
  if (change === null) return 'first';
  return change === '0' ? 'same' : 'moved';
}

/** A lower number is a better place. */
function rankMove(now: number, before: number | null) {
  if (before === null) return 'first';
  if (before === now) return 'same';
  return now < before ? 'up' : 'down';
}

/**
 * The words for a closed epoch. An epoch in which nobody joined or left, no vote was cast
 * and no open action still needs one is told in one sentence.
 */
function epochReport(credential: string, report: EpochReport): NoticeContent {
  const { epoch, currentEpoch, power, delegators, rank, activity } = report;
  const change =
    power && power.previous !== null
      ? signedAda(BigInt(power.lovelace) - BigInt(power.previous))
      : null;
  const values = {
    epoch,
    previous: epoch - 1,
    power: power ? compactAda(power.lovelace) : 'none',
    trend: powerTrend(change),
    change: change ?? '',
  };
  const links = { open: `/dreps/${encodeURIComponent(credential)}` };
  const waiting = report.open.filter(({ voted }) => !voted);
  if (
    delegators &&
    !delegators.joined &&
    !delegators.left &&
    !activity.voted &&
    !waiting.length
  )
    return { kind: 'quietEpoch', values, links };

  const listed = (text: string, { id, title, type, expiry }: Action) => ({
    text,
    values: {
      title: clip(title, LISTED_TITLE_LIMIT),
      type: type.replaceAll('-', '_'),
      left: Math.max(0, expiry - currentEpoch),
    },
    links: { action: actionLink(id) },
  });
  const lines: NoticeLine[] = [];
  if (delegators) {
    const { joined, left, largestJoined, largestLeft } = delegators;
    lines.push({
      text: 'delegators',
      values: {
        net: signed(BigInt(joined - left), String),
        joined,
        left,
        moved: joined || left ? 'yes' : 'no',
      },
    });
    if (largestJoined)
      lines.push({
        text: 'largestJoined',
        values: { amount: compactAda(largestJoined) },
      });
    if (largestLeft)
      lines.push({
        text: 'largestLeft',
        values: { amount: compactAda(largestLeft) },
      });
  }
  if (rank) {
    const { now, before } = rank;
    lines.push({
      text: 'rank',
      values: {
        rank: now,
        before: before ?? '',
        move: rankMove(now, before),
      },
    });
  }
  const { voted, eligible, covered } = activity;
  lines.push({
    text: 'activity',
    values: {
      voted,
      eligible,
      covered,
      rate: eligible ? Math.round((covered * 100) / eligible) : 0,
    },
  });
  lines.push({
    text: 'actions',
    values: { open: report.open.length, waiting: waiting.length },
  });
  // With nothing left to vote on, the soonest to close is still worth knowing.
  if (!waiting.length && report.open.length)
    lines.push(listed('next', report.open[0].action));
  return {
    kind: 'epochReport',
    values,
    links,
    lines,
    ...(waiting.length && {
      items: {
        list: waiting
          .slice(0, LISTED_ACTIONS)
          .map(({ action }) => listed('action', action)),
        hidden: Math.max(0, waiting.length - LISTED_ACTIONS),
        all: center,
      },
    }),
  };
}

export function renderNotices(
  event: VotingCenterNoticeEvent,
  ipfsGateway?: string,
) {
  const row = (
    recipient: GovernanceIdentity,
    dedupeKey: string,
    content: NoticeContent,
    sourceResponseId?: string,
    visibleToDelegatorsOf?: string,
  ) => ({
    recipient: noticeRecipient(recipient),
    dedupeKey,
    // English, for readers that do not know the kind.
    ...renderNotice(content),
    content,
    epoch: event.epoch ?? null,
    createdAt: event.at,
    sourceResponseId: sourceResponseId ?? null,
    visibleToDelegatorsOf: visibleToDelegatorsOf ?? null,
  });
  const titleOf = (title: string) => clip(title, TITLE_LIMIT);
  // The type names an untitled action. ICU select keys cannot hold a hyphen.
  const about = ({ title, type }: Action) => ({
    title: titleOf(title),
    type: type.replaceAll('-', '_'),
  });
  switch (event.kind) {
    case 'GovActionIndexed':
    case 'SurveySettled': {
      const indexed = event.kind === 'GovActionIndexed';
      const role = indexed ? 'drep' : 'delegator';
      const { id, expiry } = event.action;
      return event.recipients
        .filter((candidate) => candidate.role === role)
        .map((recipient) =>
          row(
            recipient,
            `new-action:${role}:${id}`,
            indexed
              ? {
                  kind: 'newAction',
                  values: {
                    ...about(event.action),
                    epoch: expiry,
                  },
                  links: { open: actionLink(id) },
                }
              : {
                  kind: 'newSurvey',
                  values: { ...about(event.action), epoch: expiry },
                  links: { open: liveAction(id) },
                },
          ),
        );
    }
    case 'EpochStarted':
      return event.actions
        .filter(({ action }) => action.expiry === event.epoch)
        .flatMap(({ action, participants }) =>
          participants
            .filter(({ completed }) => !completed)
            .map(({ recipient }) =>
              row(recipient, `deadline:${recipient.role}:${action.id}`, {
                kind: 'finalEpoch',
                values: {
                  ...about(action),
                  epoch: event.epoch,
                  role: recipient.role,
                },
                links: { open: reminderLink(recipient, action.id) },
              }),
            ),
        );
    case 'PollPublished': {
      const { txHash, index, title, endEpoch } = event.poll;
      const ref = `${txHash}#${index}`;
      const href = /^[a-f0-9]{64}$/.test(txHash)
        ? `/cardano-governance-surveys/${txHash}/${index}`
        : '/cardano-governance-surveys';
      return event.recipients.map((recipient) =>
        row(recipient, `new-poll:${recipient.role}:${ref}`, {
          kind: 'newPoll',
          values: {
            title: titleOf(title),
            ends: endEpoch === null ? 'no' : 'yes',
            epoch: endEpoch ?? '',
          },
          links: { open: href },
        }),
      );
    }
    case 'ActionFinalDay': {
      const { action } = event;
      const when = event.closesAt.toISOString();
      return event.participants
        .filter(({ completed }) => !completed)
        .map(({ recipient }) =>
          row(recipient, `deadline-day:${recipient.role}:${action.id}`, {
            kind: 'finalDay',
            values: {
              ...about(action),
              date: when.slice(0, 10),
              time: when.slice(11, 16),
              role: recipient.role,
            },
            links: { open: reminderLink(recipient, action.id) },
          }),
        );
    }
    case 'DRepVoteSeen': {
      const { action, txId, drepName, vote } = event;
      return event.delegators.map(({ recipient, answer }) => {
        const against = answer !== undefined && answer.choice !== vote;
        const rationale = against
          ? rationaleLink(event.rationale, ipfsGateway)
          : undefined;
        return row(
          recipient,
          voteKey(txId, action.id),
          {
            kind: 'delegatedVote',
            values: {
              drep: clip(drepName, NAME_LIMIT),
              ...about(action),
              vote,
              answer: answer?.choice ?? '',
              stance: against ? 'against' : answer ? 'same' : 'none',
              rationale: rationale ? 'yes' : 'no',
            },
            links: { open: rationale ?? record },
          },
          answer?.responseId,
        );
      });
    }
    case 'DRepReplyPosted': {
      const { replyId, action, drepId, drepName } = event;
      return event.delegators.map(({ recipient, answer }) =>
        row(
          recipient,
          replyKey(replyId),
          {
            kind: 'drepReply',
            values: {
              drep: clip(drepName, NAME_LIMIT),
              ...about(action),
              text: clip(event.text, SNIPPET_LIMIT),
            },
            links: { open: record },
          },
          answer.responseId,
          drepId,
        ),
      );
    }
    case 'SponsoredTxConfirmed': {
      if (event.count !== SPONSORED_LIMIT) return [];
      const fee = ada(event.feeLovelace);
      return [
        row(event.wallet, 'sponsored-used-up', {
          kind: 'sponsorshipUsedUp',
          values: {
            count: SPONSORED_LIMIT,
            priced: fee ? 'yes' : 'no',
            fee: fee ?? '',
          },
        }),
      ];
    }
    case 'NoteHidden':
      return [
        row(event.author, `note-hidden:${event.noteId}:${event.decisionId}`, {
          kind: 'noteHidden',
          values: { ...about(event.action) },
          links: { open: liveAction(event.action.id) },
        }),
      ];
    case 'DelegationChanged': {
      const { drep, joined, left, fromEpoch, toEpoch } = event;
      if (!joined.count && !left.count) return [];
      const amount = ({ lovelace }: DelegationTally) =>
        lovelace === null ? 'unknown' : compactAda(lovelace);
      return [
        row(drep, `drep-delegation:${event.afterSlot}:${event.throughSlot}`, {
          kind: 'delegation',
          values: {
            change:
              joined.count && left.count
                ? 'both'
                : joined.count
                  ? 'joined'
                  : 'left',
            joined: joined.count,
            joinedAmount: amount(joined),
            left: left.count,
            leftAmount: amount(left),
            span: fromEpoch === toEpoch ? 'one' : 'several',
            fromEpoch,
            toEpoch,
          },
          links: {
            open: `/dreps/${encodeURIComponent(drep.credential)}/timeline?category=d&cursor=${toEpoch}`,
          },
        }),
      ];
    }
    case 'EpochReported':
      return [
        row(
          event.drep,
          `epoch-report:${event.report.epoch}`,
          epochReport(event.drep.credential, event.report),
        ),
      ];
    case 'ReportDecided':
      return [
        row(event.reporter, `report-decided:${event.reportId}`, {
          kind: 'reportDecided',
          values: {
            ...about(event.action),
            decision: event.decision,
          },
          links: { open: actionLink(event.action.id) },
        }),
      ];
  }
}

/**
 * The notice for a followed DRep's vote. The DRep name and action title fall back to their
 * IDs when they could not be read. The inbox folds a DRep's votes by the DRep ID and
 * action ID in the notice's dedupe key.
 */
export function followedVoteNotice(vote: {
  drepId: string;
  drepName?: string | null;
  vote: string;
  actionId: string;
  actionTitle?: string | null;
}) {
  const title = clip(vote.actionTitle ?? '', TITLE_LIMIT);
  const content: NoticeContent = {
    kind: 'followedVote',
    values: {
      drep: clip(vote.drepName ?? '', NAME_LIMIT) || vote.drepId,
      vote: vote.vote,
      action: vote.actionId,
      titled: title ? 'yes' : 'no',
      title,
    },
    links: {
      open: validActionId(vote.actionId)
        ? `/cardano-governance-actions/${encodeURIComponent(vote.actionId)}`
        : '/cardano-governance-actions',
    },
  };
  return { ...renderNotice(content), content };
}

// A followed vote's key is `adder:<block>:<tx>:<DRep ID>:<action ID>`; the inbox folds by them.
const followedVoteParts = `CASE WHEN "dedupeKey" LIKE 'adder:%' THEN split_part("dedupeKey", ':', 4) END AS "followedDrep",
  CASE WHEN "dedupeKey" LIKE 'adder:%' THEN split_part("dedupeKey", ':', 5) END AS "followedAction"`;

export type NoticeOwner = GovernanceIdentity & { delegatedTo?: string };
// The bell shows the newest notices; pagination comes with high-volume producers.
export const INBOX_LIMIT = 100;
const visible = `recipient = $1 AND "dedupeKey" IS NOT NULL AND "deletedAt" IS NULL AND NOT "isArchived"
  AND ("visibleToDelegatorsOf" IS NULL OR "visibleToDelegatorsOf" = $2)`;

@Injectable()
export class VotingCenterNotices {
  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
  ) {}

  async accept(
    event: VotingCenterNoticeEvent,
    db: DataSource | EntityManager = this.db,
  ) {
    const notices = renderNotices(
      event,
      this.config.get<string>('IPFS_GATEWAY_URL'),
    );
    if (!notices.length) return;
    const preference = preferenceEventOf(event.kind);
    await db.query(
      `INSERT INTO notification
      (recipient, "dedupeKey", title, message, content, epoch, "createdAt", "sourceResponseId", "visibleToDelegatorsOf")
      SELECT * FROM jsonb_to_recordset($1::jsonb) AS notice(
        recipient text, "dedupeKey" text, title text, message text, content jsonb, epoch integer, "createdAt" timestamp,
        "sourceResponseId" text, "visibleToDelegatorsOf" text)
      WHERE ${preferenceAllows('notice.recipient', '$2', 'site')}
      ON CONFLICT (recipient, "dedupeKey") DO NOTHING`,
      [JSON.stringify(notices), preference],
    );
    const origin = siteOrigin(this.config);
    for (const channel of this.chats()) {
      const { job, link, destination } = CHAT_CHANNELS[channel];
      // A recipient's chats are told even when they switched the inbox off for this event.
      await db.query(
        `INSERT INTO ${job} (recipient, notice_key, source_response_id, event, ${destination}, message, content)
        SELECT n.recipient, n.key, n.response, $2, l.${destination}, n.message, n.content
        FROM jsonb_to_recordset($1::jsonb) AS n(recipient text, key text, response text, message text, content jsonb)
        JOIN ${link} l ON l.recipient = n.recipient
        WHERE l.${destination} IS NOT NULL
        AND ${preferenceAllows('n.recipient', '$2', channel)}
        ON CONFLICT DO NOTHING`,
        [
          JSON.stringify(
            notices.map((notice) => ({
              recipient: notice.recipient,
              key: notice.dedupeKey,
              response: notice.sourceResponseId,
              message: chatNotice(notice.content, 'en', channel, origin),
              content: notice.content,
            })),
          ),
          preference,
        ],
      );
    }
  }

  /** Chats with a configured sender; without one, queued jobs would only grow the table. */
  private chats(): ChatChannel[] {
    return [
      ...(this.config.get<string>('NOTIFICATION_TELEGRAM_BOT_TOKEN')
        ? (['telegram'] as const)
        : []),
      ...(discordConfig(this.config) ? (['discord'] as const) : []),
      ...(signalConfig(this.config) ? (['signal'] as const) : []),
      ...(emailConfig(this.config) ? (['email'] as const) : []),
      ...(pushConfig(this.config) ? (['push'] as const) : []),
    ];
  }

  /** Remembers a verified identity so action notices can reach it. */
  async register(owner: GovernanceIdentity) {
    await this.db.query(
      `INSERT INTO notification_recipient (recipient, role, credential) VALUES ($1, $2, $3)
      ON CONFLICT (recipient) DO UPDATE SET seen_at = now()
      WHERE notification_recipient.seen_at < now() - interval '1 hour'`,
      [noticeRecipient(owner), owner.role, owner.credential],
    );
  }

  /**
   * Takes back what `event` undid. A removed reply also leaves the inboxes that already
   * read it, because its notice quotes a private text its author withdrew.
   * Pass `db` to run inside a caller's transaction.
   */
  async rollback(event: NoticeRollback, db?: EntityManager) {
    const { column, job, value } = rollbackTarget(event);
    const remove = async (db: EntityManager) => {
      await db.query(
        `DELETE FROM notification WHERE ${column} = $1${
          event.kind === 'ReplyRemoved' ? '' : ' AND NOT "isRead"'
        }`,
        [value],
      );
      // Chat messages already sent cannot be recalled. Unsent ones go too, including
      // those queued for someone who switched the inbox off for the event.
      for (const chat of Object.values(CHAT_CHANNELS))
        await db.query(
          `DELETE FROM ${chat.job} WHERE ${job} = $1 AND sent_at IS NULL`,
          [value],
        );
    };
    if (db) await remove(db);
    else await this.db.transaction(remove);
  }

  async list(owner: NoticeOwner) {
    await this.register(owner);
    return this.db.query(
      `SELECT id, title, message, content, type, "createdAt", "isRead", "isArchived", epoch,
      ${followedVoteParts} FROM notification
      WHERE ${visible} ORDER BY "isRead", "createdAt" DESC, id DESC LIMIT $3`,
      [noticeRecipient(owner), owner.delegatedTo ?? null, INBOX_LIMIT],
    );
  }

  async mark(owner: NoticeOwner, id: string, read: boolean) {
    const [changed] = await this.db.query<{ id: number }[]>(
      `WITH changed AS (
      UPDATE notification SET "isRead" = $4 WHERE ${visible} AND id = $3 RETURNING id
    ) SELECT id FROM changed`,
      [noticeRecipient(owner), owner.delegatedTo ?? null, id, read],
    );
    if (!changed) throw new NotFoundException('Notification not found');
    return changed;
  }
}
