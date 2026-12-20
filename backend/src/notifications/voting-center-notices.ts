import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
import { ipfsGatewayRoot } from '../common/ipfs-gateway';
import { SPONSORED_LIMIT } from '../voting-center-fees/fees.contract';
import {
  preferenceAllows,
  preferenceEventOf,
} from './notification-preferences';
import { CHAT_CHANNELS, type ChatChannel } from './chat-channels';
import { discordConfig } from './discord';
import { signalConfig } from './signal';
import { siteOrigin } from './site-origin';
import { noticeRecipient } from './voting-center-notice.contract';
import type {
  NoticeRollback,
  VotingCenterNoticeEvent,
} from './voting-center-notice.contract';

const plain = (value: string) => value.replace(/\s+/gu, ' ').trim();
const markdownText = (value: string) =>
  plain(value).replace(/[!-/:-@\[-`{-~]/g, '\\$&');
const withLink = (message: string, label: string, href: string) =>
  `${message}\n\n[${label}](${href})`;
const center = '/voting-center';
const record = `${center}/record`;
const validActionId = (id: string) => /^[a-f0-9]{64}#\d+$/.test(id);
const actionLink = (id: string) =>
  validActionId(id) ? `${center}/actions/${encodeURIComponent(id)}` : center;
const liveAction = (id: string) =>
  validActionId(id) ? `${center}#${encodeURIComponent(id)}` : center;
const voteKey = (txId: string, actionId: string) =>
  `drep-vote:${txId}:${actionId}`;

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

function movementText(
  verb: string,
  { count, lovelace }: { count: number; lovelace: string | null },
) {
  const who = count === 1 ? '1 delegator' : `${count} delegators`;
  return `${who} ${verb} ${lovelace === null ? 'with an unknown amount' : `with ${compactAda(lovelace)}`}`;
}

// Untrusted metadata is bounded so a chat message stays within Discord's 2,000 characters.
const TITLE_LIMIT = 200;
const NAME_LIMIT = 80;
const SNIPPET_LIMIT = 120;
const clip = (value: string, limit: number) => {
  const characters = Array.from(plain(value));
  return characters.length > limit
    ? `${characters.slice(0, limit).join('')}…`
    : characters.join('');
};

export function renderNotices(
  event: VotingCenterNoticeEvent,
  ipfsGateway?: string,
) {
  const row = (
    recipient: GovernanceIdentity,
    dedupeKey: string,
    title: string,
    message: string,
    sourceResponseId?: string,
    visibleToDelegatorsOf?: string,
  ) => ({
    recipient: noticeRecipient(recipient),
    dedupeKey,
    title,
    message,
    epoch: event.epoch ?? null,
    createdAt: event.at,
    sourceResponseId: sourceResponseId ?? null,
    visibleToDelegatorsOf: visibleToDelegatorsOf ?? null,
  });
  const titleOf = (title: string) =>
    `“${markdownText(clip(title, TITLE_LIMIT))}”`;
  switch (event.kind) {
    case 'GovActionIndexed':
    case 'SurveySettled': {
      const indexed = event.kind === 'GovActionIndexed';
      const role = indexed ? 'drep' : 'delegator';
      const { id, title, type, expiry } = event.action;
      return event.recipients
        .filter((candidate) => candidate.role === role)
        .map((recipient) =>
          row(
            recipient,
            `new-action:${role}:${id}`,
            indexed ? 'New action to vote on' : 'New action to answer',
            indexed
              ? withLink(
                  `${titleOf(title)}, ${/^[aeiou]/i.test(type) ? 'an' : 'a'} ${markdownText(type)}, closes at the end of epoch ${expiry}.`,
                  'Open it',
                  actionLink(id),
                )
              : withLink(
                  `${titleOf(title)} is open until the end of epoch ${expiry}.`,
                  'Answer it',
                  liveAction(id),
                ),
          ),
        );
    }
    case 'EpochStarted':
      return event.actions
        .filter(({ action }) => action.expiry === event.epoch)
        .flatMap(({ action, participants }) =>
          participants
            .filter(({ completed }) => !completed)
            .map(({ recipient }) => {
              const isDrep = recipient.role === 'drep';
              return row(
                recipient,
                `deadline:${recipient.role}:${action.id}`,
                'Closes in under one epoch',
                withLink(
                  `${titleOf(action.title)} closes at the end of epoch ${event.epoch}. ${isDrep ? 'You have not voted.' : 'You have not answered it.'}`,
                  isDrep ? 'Open it' : 'Answer it',
                  isDrep ? actionLink(action.id) : liveAction(action.id),
                ),
              );
            }),
        );
    case 'PollPublished': {
      const { txHash, index, title, endEpoch } = event.poll;
      const ref = `${txHash}#${index}`;
      const href = /^[a-f0-9]{64}$/.test(txHash)
        ? `/cardano-governance-surveys/${txHash}/${index}`
        : '/cardano-governance-surveys';
      return event.recipients.map((recipient) =>
        row(
          recipient,
          `new-poll:${recipient.role}:${ref}`,
          'New poll to answer',
          withLink(
            `${titleOf(title)} is open${endEpoch === null ? '' : ` until the end of epoch ${endEpoch}`}.`,
            'Answer it',
            href,
          ),
        ),
      );
    }
    case 'ActionFinalDay': {
      const { action } = event;
      const when = event.closesAt.toISOString();
      return event.participants
        .filter(({ completed }) => !completed)
        .map(({ recipient }) => {
          const isDrep = recipient.role === 'drep';
          return row(
            recipient,
            `deadline-day:${recipient.role}:${action.id}`,
            'Closes in under a day',
            withLink(
              `${titleOf(action.title)} closes on ${when.slice(0, 10)} at ${when.slice(11, 16)} UTC. ${isDrep ? 'You have not voted.' : 'You have not answered it.'}`,
              isDrep ? 'Open it' : 'Answer it',
              isDrep ? actionLink(action.id) : liveAction(action.id),
            ),
          );
        });
    }
    case 'DRepVoteSeen': {
      const { action, txId, drepName, vote } = event;
      return event.delegators.map(({ recipient, answer }) => {
        const against = answer !== undefined && answer.choice !== vote;
        const rationale = against
          ? rationaleLink(event.rationale, ipfsGateway)
          : undefined;
        const voted = `They voted ${vote} on ${titleOf(action.title)}`;
        const message = against
          ? `${voted}. You answered ${answer.choice}.`
          : `${voted}${answer ? ', as you answered' : ''}.`;
        return row(
          recipient,
          voteKey(txId, action.id),
          `${clip(drepName, NAME_LIMIT)} voted${against ? ' against your answer' : ''}`,
          withLink(
            message,
            rationale ? 'Read their rationale' : 'See your record',
            rationale ?? record,
          ),
          answer?.responseId,
        );
      });
    }
    case 'DRepReplyPosted': {
      const { replyId, action, drepId, drepName } = event;
      const snippet = markdownText(clip(event.text, SNIPPET_LIMIT));
      return event.delegators.map(({ recipient, answer }) =>
        row(
          recipient,
          `reply:${replyId}`,
          `${clip(drepName, NAME_LIMIT)} replied`,
          withLink(
            `On ${titleOf(action.title)}: “${snippet}”`,
            'Read the reply',
            liveAction(action.id),
          ),
          answer.responseId,
          drepId,
        ),
      );
    }
    case 'SponsoredTxConfirmed': {
      if (event.count !== SPONSORED_LIMIT) return [];
      const fee = ada(event.feeLovelace);
      return [
        row(
          event.wallet,
          'sponsored-used-up',
          'Your sponsored transactions are used up',
          `1694.io paid the fees of your first ${SPONSORED_LIMIT} transactions. From now on your wallet pays${fee ? `, about ₳ ${fee} a transaction` : ''}.`,
        ),
      ];
    }
    case 'NoteHidden':
      return [
        row(
          event.author,
          `note-hidden:${event.noteId}:${event.decisionId}`,
          'Your note was hidden',
          withLink(
            `1694.io hid your note on ${titleOf(event.action.title)}. The copy on the chain stays.`,
            'See why',
            liveAction(event.action.id),
          ),
        ),
      ];
    case 'DelegationChanged': {
      const { drep, joined, left, fromEpoch, toEpoch } = event;
      const parts = [
        ...(joined.count ? [movementText('joined', joined)] : []),
        ...(left.count ? [movementText('left', left)] : []),
      ];
      if (!parts.length) return [];
      const sentence = parts.join(', ');
      const epochs =
        fromEpoch === toEpoch
          ? `in epoch ${toEpoch}`
          : `in epochs ${fromEpoch}–${toEpoch}`;
      return [
        row(
          drep,
          `drep-delegation:${event.afterSlot}:${event.throughSlot}`,
          joined.count && left.count
            ? 'Delegators joined and left you'
            : `${(joined.count || left.count) === 1 ? 'A delegator' : 'Delegators'} ${joined.count ? 'joined' : 'left'} you`,
          withLink(
            `${sentence} ${epochs}.`,
            'See your Timeline',
            `/dreps/${encodeURIComponent(drep.credential)}/timeline?category=d&cursor=${toEpoch}`,
          ),
        ),
      ];
    }
    case 'ReportDecided':
      return [
        row(
          event.reporter,
          `report-decided:${event.reportId}`,
          'Your report was reviewed',
          withLink(
            `1694.io reviewed your report on ${titleOf(event.action.title)} and ${event.decision === 'hide' ? 'hid' : 'kept'} the note.`,
            'See the note',
            actionLink(event.action.id),
          ),
        ),
      ];
  }
}

export const FOLLOWED_VOTE_TITLE = 'A DRep you follow voted';

/**
 * The notice for a followed DRep's vote, read by the inbox and by `chatText`. The DRep
 * name and action title fall back to their IDs when they could not be read. The inbox
 * folds a DRep's votes by the DRep ID and action ID in the notice's dedupe key.
 */
export function followedVoteNotice(vote: {
  drepId: string;
  drepName?: string | null;
  vote: string;
  actionId: string;
  actionTitle?: string | null;
}) {
  const name = vote.drepName?.trim()
    ? markdownText(clip(vote.drepName, NAME_LIMIT))
    : vote.drepId;
  const action = vote.actionTitle?.trim()
    ? `“${markdownText(clip(vote.actionTitle, TITLE_LIMIT))}”`
    : markdownText(vote.actionId);
  const href = validActionId(vote.actionId)
    ? `/cardano-governance-actions/${encodeURIComponent(vote.actionId)}`
    : '/cardano-governance-actions';
  return {
    title: FOLLOWED_VOTE_TITLE,
    message: withLink(
      `${name} voted ${vote.vote} on ${action}.`,
      'Open the action',
      href,
    ),
  };
}

const link = /\[([^\]]*)\]\(([^)\s]+)\)/g;
const unescape = (value: string) => value.replace(/\\([!-/:-@[-`{-~])/g, '$1');

/**
 * A notice as a chat message: plain text for Telegram, Markdown for Discord. Site links
 * become absolute on `origin`; without one they are left out.
 */
export function chatText(
  notice: { title: string; message: string },
  channel: ChatChannel,
  origin?: string,
) {
  const absolute = (href: string) =>
    href.startsWith('https://')
      ? href
      : origin && href.startsWith('/')
        ? `${origin}${href}`
        : null;
  const body = notice.message
    .replace(link, (_, label: string, href: string) => {
      const url = absolute(href);
      if (!url) return '';
      return channel === 'discord'
        ? `[${label}](<${url}>)`
        : `${label}: ${url}`;
    })
    .trim();
  return channel === 'discord'
    ? `**${markdownText(notice.title)}**\n${body}`
    : `${notice.title}\n\n${unescape(body)}`;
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
      (recipient, "dedupeKey", title, message, epoch, "createdAt", "sourceResponseId", "visibleToDelegatorsOf")
      SELECT * FROM jsonb_to_recordset($1::jsonb) AS notice(
        recipient text, "dedupeKey" text, title text, message text, epoch integer, "createdAt" timestamp,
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
        `INSERT INTO ${job} (recipient, notice_key, source_response_id, event, ${destination}, message)
        SELECT n.recipient, n.key, n.response, $2, l.${destination}, n.message
        FROM jsonb_to_recordset($1::jsonb) AS n(recipient text, key text, response text, message text)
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
              message: chatText(notice, channel, origin),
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

  /** Pass `db` to run inside a caller's transaction (Adder rollback). */
  async rollback(event: NoticeRollback, db?: EntityManager) {
    const [column, value] =
      event.kind === 'VoteRolledBack'
        ? ['"dedupeKey"', voteKey(event.txId, event.actionId)]
        : ['"sourceResponseId"', event.responseId];
    const job =
      event.kind === 'VoteRolledBack' ? 'notice_key' : 'source_response_id';
    const remove = async (db: EntityManager) => {
      await db.query(
        `DELETE FROM notification WHERE ${column} = $1 AND NOT "isRead"`,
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
      `SELECT id, title, message, type, "createdAt", "isRead", "isArchived", epoch,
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
