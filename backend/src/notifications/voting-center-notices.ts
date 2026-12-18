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
  const titleOf = (title: string) => `“${markdownText(title)}”`;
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
                  `${titleOf(title)}, a ${markdownText(type)}, closes at the end of epoch ${expiry}.`,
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
          `${plain(drepName)} voted${against ? ' against your answer' : ''}`,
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
      const characters = Array.from(plain(event.text));
      const snippet = markdownText(characters.slice(0, 120).join(''));
      return event.delegators.map(({ recipient, answer }) =>
        row(
          recipient,
          `reply:${replyId}`,
          `${plain(drepName)} replied`,
          withLink(
            `On ${titleOf(action.title)}: “${snippet}${characters.length > 120 ? '…' : ''}”`,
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
    await db.query(
      `INSERT INTO notification
      (recipient, "dedupeKey", title, message, epoch, "createdAt", "sourceResponseId", "visibleToDelegatorsOf")
      SELECT * FROM jsonb_to_recordset($1::jsonb) AS notice(
        recipient text, "dedupeKey" text, title text, message text, epoch integer, "createdAt" timestamp,
        "sourceResponseId" text, "visibleToDelegatorsOf" text)
      WHERE $2::text IS NULL OR ${preferenceAllows('notice.recipient', '$2', 'site')}
      ON CONFLICT (recipient, "dedupeKey") DO NOTHING`,
      [JSON.stringify(notices), preferenceEventOf(event.kind)],
    );
  }

  async rollback(event: NoticeRollback) {
    if (event.kind === 'VoteRolledBack') {
      await this.db.query(
        'DELETE FROM notification WHERE "dedupeKey" = $1 AND NOT "isRead"',
        [voteKey(event.txId, event.actionId)],
      );
    } else {
      await this.db.query(
        'DELETE FROM notification WHERE "sourceResponseId" = $1 AND NOT "isRead"',
        [event.responseId],
      );
    }
  }

  async list(owner: NoticeOwner) {
    return this.db.query(
      `SELECT id, title, message, type, "createdAt", "isRead", "isArchived", epoch FROM notification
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
