import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import type { ChatChannel } from '../../notifications/shared/chat-channels';
import { ChatLinks } from '../../notifications/shared/chat-links';
import { chatText } from '../../notifications/shared/chat-text';
import { discordConfig } from './discord';
import { emailConfig } from '../../notifications/shared/email';
import { NOTIFICATION_LOCK } from '../../notifications/shared/notification-lock';
import { preferenceAllows } from '../../notifications/shared/preference-allows';
import { signalConfig } from '../../notifications/shared/signal';
import { pushConfig } from '../../notifications/shared/web-push';
import { siteOrigin } from '../../notifications/shared/site-origin';
import { followedVoteNotice } from './voting-center-notices';

const followedVote = "'followed-drep-vote'";
/** Votes told per batch; a busy block drains over the next batches. */
export const FOLLOWER_BATCH = 50;

/** What a vote notice names: DRep names and action titles, keyed by DRep ID and `<tx>#<index>`. */
export type VoteLabelSet = {
  names: Map<string, string | null>;
  titles: Map<string, string | null>;
};

export interface VoteLabelReader {
  read(dreps: string[], actions: string[]): Promise<VoteLabelSet>;
}

type PendingVote = {
  id: string;
  drep: string;
  actionId: string;
  vote: string;
  at: Date;
};

/** Writes the notices followers get about the votes the Adder webhook stored. */
export class FollowedVoteWriter {
  private readonly telegram: ChatLinks;
  private readonly discord: ChatLinks;
  private readonly signal: ChatLinks;
  private readonly email: ChatLinks;
  private readonly push: ChatLinks;

  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly labels: VoteLabelReader,
  ) {
    this.telegram = new ChatLinks(db, 'telegram');
    this.discord = new ChatLinks(db, 'discord');
    this.signal = new ChatLinks(db, 'signal');
    this.email = new ChatLinks(db, 'email');
    this.push = new ChatLinks(db, 'push');
  }

  /**
   * Tells followers about stored votes not yet notified, oldest first, naming the DRep
   * and the action. The labels are read with no lock held; the notices and the done
   * mark are written together, so a vote is notified once.
   */
  async tellBatch(): Promise<number> {
    const pending: PendingVote[] = await this.db.query(
      `SELECT id, drep, action_id AS "actionId", vote, coalesce(block_at, now()) AS at
      FROM notification_adder_vote WHERE followers_done_at IS NULL
      ORDER BY slot, id LIMIT $1`,
      [FOLLOWER_BATCH],
    );
    if (!pending.length) return 0;
    const { names, titles } = await this.labels.read(
      pending.map((vote) => vote.drep),
      pending.map((vote) => vote.actionId),
    );
    const notices = pending.map((vote) => ({
      vote,
      notice: followedVoteNotice({
        drepId: vote.drep,
        drepName: names.get(vote.drep),
        vote: vote.vote,
        actionId: vote.actionId,
        actionTitle: titles.get(vote.actionId.toLowerCase()),
      }),
    }));
    const origin = siteOrigin(this.config);
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const claimed: { id: string }[] = await db.query(
        `WITH done AS (UPDATE notification_adder_vote SET followers_done_at = now()
        WHERE id = ANY($1::text[]) AND followers_done_at IS NULL RETURNING id)
        SELECT id FROM done`,
        [pending.map((vote) => vote.id)],
      );
      const ids = new Set(claimed.map(({ id }) => id));
      const fresh = notices.filter(({ vote }) => ids.has(vote.id));
      if (!fresh.length) return;
      const voteIds = fresh.map(({ vote }) => vote.id);
      const dreps = fresh.map(({ vote }) => vote.drep);
      const contents = fresh.map(({ notice }) => notice.content);
      await db.query(
        `INSERT INTO notification (recipient, "dedupeKey", title, message, "createdAt", content)
        SELECT s.recipient, 'adder:' || v.id, v.title, v.message, v.at, v.content
        FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::timestamp[], $6::jsonb[])
          AS v(id, drep, title, message, at, content)
        JOIN notification_subscription s ON s.drep = v.drep
        WHERE ${preferenceAllows('s.recipient', followedVote, 'site')}
        ON CONFLICT (recipient, "dedupeKey") DO NOTHING`,
        [
          voteIds,
          dreps,
          fresh.map(({ notice }) => notice.title),
          fresh.map(({ notice }) => notice.message),
          fresh.map(({ vote }) => vote.at),
          contents.map((content) => JSON.stringify(content)),
        ],
      );
      const chat = (channel: ChatChannel) =>
        fresh.map(({ notice }) => chatText(notice, channel, origin));
      await this.telegram.queue(db, voteIds, dreps, chat('telegram'), contents);
      // Without a full configuration no worker sends or parks a channel's jobs, so
      // queueing them would only grow the table.
      if (discordConfig(this.config))
        await this.discord.queue(db, voteIds, dreps, chat('discord'), contents);
      if (signalConfig(this.config))
        await this.signal.queue(db, voteIds, dreps, chat('signal'), contents);
      if (emailConfig(this.config))
        await this.email.queue(db, voteIds, dreps, chat('email'), contents);
      if (pushConfig(this.config))
        await this.push.queue(db, voteIds, dreps, chat('push'), contents);
    });
    return pending.length;
  }
}
