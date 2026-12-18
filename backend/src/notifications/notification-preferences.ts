import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import type {
  GovernanceIdentity,
  GovernanceRole,
} from '../auth/governance-session.contract';
import { NOTIFICATION_LOCK } from './notification-lock';
import { CHAT_CHANNELS, isChatChannel } from './chat-channels';
import {
  noticeRecipient,
  type VotingCenterNoticeEvent,
} from './voting-center-notice.contract';

export const notificationChannelSchema = z.enum([
  'site',
  'telegram',
  'discord',
]);
export type NotificationChannel = z.infer<typeof notificationChannelSchema>;

export const notificationEventSchema = z.enum([
  'followed-drep-vote',
  'delegated-drep-vote',
  'drep-reply',
  'new-action',
  'deadline',
]);
export type NotificationEvent = z.infer<typeof notificationEventSchema>;

// Which channels can carry an event today, and which roles ever receive it.
// Chat channels (Telegram, Discord) only carry followed-DRep votes; a role outside `roles` is never sent the event.
const EVENTS: Record<
  NotificationEvent,
  {
    channels: readonly NotificationChannel[];
    roles?: readonly GovernanceRole[];
  }
> = {
  'followed-drep-vote': { channels: ['site', 'telegram', 'discord'] },
  'delegated-drep-vote': { channels: ['site'], roles: ['delegator'] },
  'drep-reply': { channels: ['site'], roles: ['delegator'] },
  'new-action': { channels: ['site'], roles: ['drep', 'delegator'] },
  deadline: { channels: ['site'], roles: ['drep', 'delegator'] },
};

// Account and moderation notices (sponsorship used up, note hidden, report reviewed)
// have no preference: their recipient must always be told.
const NOTICE_EVENT: Partial<
  Record<VotingCenterNoticeEvent['kind'], NotificationEvent>
> = {
  GovActionIndexed: 'new-action',
  SurveySettled: 'new-action',
  EpochStarted: 'deadline',
  DRepVoteSeen: 'delegated-drep-vote',
  DRepReplyPosted: 'drep-reply',
};
export const preferenceEventOf = (kind: VotingCenterNoticeEvent['kind']) =>
  NOTICE_EVENT[kind] ?? null;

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
              ? !disabled.has(`${event}:${channel}`)
              : null,
          ]),
        ) as NotificationPreference['channels'],
      }));
  }

  async set(
    owner: GovernanceIdentity,
    event: NotificationEvent,
    channel: NotificationChannel,
    enabled: boolean,
  ): Promise<void> {
    if (
      !receives(owner.role, event) ||
      !EVENTS[event].channels.includes(channel)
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
      // Every chat job is a followed-DRep vote: switching it off cancels unsent ones.
      if (!enabled && isChatChannel(channel))
        await db.query(
          `DELETE FROM ${CHAT_CHANNELS[channel].job} WHERE recipient = $1 AND sent_at IS NULL`,
          [recipient],
        );
    });
  }
}

function receives(role: GovernanceRole, event: NotificationEvent) {
  const roles = EVENTS[event].roles;
  return !roles || roles.includes(role);
}
