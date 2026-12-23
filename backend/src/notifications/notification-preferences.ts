import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import type {
  GovernanceIdentity,
  GovernanceRole,
} from '../auth/governance-session.contract';
import type { MessageLocale } from '../entity-messages/entity-message.contract';
import { NOTIFICATION_LOCK } from './notification-lock';
import {
  notificationLocale,
  rememberNotificationLocale,
  setNotificationLocale,
} from './notification-locale';
import {
  CHAT_CHANNELS,
  chatChannelNames,
  isChatChannel,
} from './chat-channels';
import {
  noticeRecipient,
  type VotingCenterNoticeEvent,
} from './voting-center-notice.contract';

export const notificationChannelSchema = z.enum(['site', ...chatChannelNames]);
export type NotificationChannel = z.infer<typeof notificationChannelSchema>;

export const notificationEventSchema = z.enum([
  'followed-drep-vote',
  'delegated-drep-vote',
  'drep-reply',
  'drep-delegation',
  'new-action',
  'new-poll',
  'deadline',
  'note-hidden',
  'report-decided',
  'sponsorship-used-up',
]);
export type NotificationEvent = z.infer<typeof notificationEventSchema>;

export const NOTIFICATION_CHANNELS: readonly NotificationChannel[] =
  notificationChannelSchema.options;
const ALL = NOTIFICATION_CHANNELS;

// Which channels can carry an event, which roles ever receive it, and which channels
// cannot be switched off. A role outside `roles` is never sent the event.
const EVENTS: Record<
  NotificationEvent,
  {
    channels: readonly NotificationChannel[];
    roles?: readonly GovernanceRole[];
    fixed?: readonly NotificationChannel[];
  }
> = {
  'followed-drep-vote': { channels: ALL },
  'delegated-drep-vote': { channels: ALL, roles: ['delegator'] },
  'drep-reply': { channels: ALL, roles: ['delegator'] },
  'drep-delegation': { channels: ALL, roles: ['drep'] },
  'new-action': { channels: ALL, roles: ['drep', 'delegator'] },
  'new-poll': {
    channels: ALL,
    roles: ['drep', 'delegator', 'spo', 'committee'],
  },
  deadline: { channels: ALL, roles: ['drep', 'delegator'] },
  // Account and moderation notices: their recipient is always told in the inbox.
  'note-hidden': { channels: ALL, fixed: ['site'] },
  'report-decided': { channels: ALL, fixed: ['site'] },
  'sponsorship-used-up': { channels: ALL, fixed: ['site'] },
};

const NOTICE_EVENT: Record<VotingCenterNoticeEvent['kind'], NotificationEvent> =
  {
    GovActionIndexed: 'new-action',
    SurveySettled: 'new-action',
    PollPublished: 'new-poll',
    EpochStarted: 'deadline',
    ActionFinalDay: 'deadline',
    DRepVoteSeen: 'delegated-drep-vote',
    DRepReplyPosted: 'drep-reply',
    DelegationChanged: 'drep-delegation',
    SponsoredTxConfirmed: 'sponsorship-used-up',
    NoteHidden: 'note-hidden',
    ReportDecided: 'report-decided',
  };
export const preferenceEventOf = (kind: VotingCenterNoticeEvent['kind']) =>
  NOTICE_EVENT[kind];

/** True when `channel` always carries `event` and cannot be switched off. */
export const isFixed = (
  event: NotificationEvent,
  channel: NotificationChannel,
) => EVENTS[event].fixed?.includes(channel) ?? false;

/** True unless `recipient` (a SQL expression) switched `event` off for `channel`. */
export const preferenceAllows = (
  recipient: string,
  event: string,
  channel: NotificationChannel,
) => `NOT EXISTS (SELECT 1 FROM notification_preference p
  WHERE p.recipient = ${recipient} AND p.event = ${event}
  AND p.channel = '${channel}' AND NOT p.enabled)`;

export type NotificationPreference = {
  event: NotificationEvent;
  /** `null`: the channel cannot carry this event. */
  channels: Record<NotificationChannel, boolean | null>;
  /** Channels that always carry this event; shown on and cannot be changed. */
  fixed: NotificationChannel[];
};

@Injectable()
export class NotificationPreferences {
  constructor(private readonly db: DataSource) {}

  async list(owner: GovernanceIdentity): Promise<NotificationPreference[]> {
    const off: { event: string; channel: string }[] = await this.db.query(
      'SELECT event, channel FROM notification_preference WHERE recipient = $1 AND NOT enabled',
      [noticeRecipient(owner)],
    );
    const disabled = new Set(off.map((row) => `${row.event}:${row.channel}`));
    return notificationEventSchema.options
      .filter((event) => receives(owner.role, event))
      .map((event) => ({
        event,
        channels: Object.fromEntries(
          notificationChannelSchema.options.map((channel) => [
            channel,
            EVENTS[event].channels.includes(channel)
              ? isFixed(event, channel) || !disabled.has(`${event}:${channel}`)
              : null,
          ]),
        ) as NotificationPreference['channels'],
        fixed: [...(EVENTS[event].fixed ?? [])],
      }));
  }

  async set(
    owner: GovernanceIdentity,
    event: NotificationEvent,
    channel: NotificationChannel,
    enabled: boolean,
    locale?: MessageLocale,
  ): Promise<void> {
    if (
      !receives(owner.role, event) ||
      !EVENTS[event].channels.includes(channel) ||
      isFixed(event, channel)
    )
      throw new BadRequestException('Notification preference is not available');
    const recipient = noticeRecipient(owner);
    await this.db.transaction(async (db) => {
      // Serialize with ingestion and the delivery worker, as unsubscribe does.
      await db.query(NOTIFICATION_LOCK);
      await db.query(
        `INSERT INTO notification_preference (recipient, event, channel, enabled)
        VALUES ($1, $2, $3, $4) ON CONFLICT (recipient, event, channel)
        DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()`,
        [recipient, event, channel, enabled],
      );
      // Switching an event off for a chat cancels that event's unsent jobs there.
      if (!enabled && isChatChannel(channel))
        await db.query(
          `DELETE FROM ${CHAT_CHANNELS[channel].job} WHERE recipient = $1 AND event = $2 AND sent_at IS NULL`,
          [recipient, event],
        );
      await rememberNotificationLocale(db, owner, locale);
    });
  }

  locale(owner: GovernanceIdentity) {
    return notificationLocale(this.db, noticeRecipient(owner));
  }

  setLocale(owner: GovernanceIdentity, locale: MessageLocale) {
    return setNotificationLocale(this.db, owner, locale);
  }
}

function receives(role: GovernanceRole, event: NotificationEvent) {
  const roles = EVENTS[event].roles;
  return !roles || roles.includes(role);
}
