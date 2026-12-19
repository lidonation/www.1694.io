import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import {
  Inject,
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { createHash, randomBytes } from 'node:crypto';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
import { parseAdderGovernance } from './adder-event';
import { canonicalSubscribedDrep } from './notification-subscriptions';
import { preferenceAllows } from './notification-preferences';
import { noticeRecipient } from './voting-center-notice.contract';
import { CHAT_SEND_TIMEOUT_MS, NOTIFICATION_LOCK } from './notification-lock';
import { ChatDelivery, rateLimited } from './chat-delivery';
import type { ChatChannel, ChatChannelAdapter } from './chat-channels';
import { VotingCenterNotices } from './voting-center-notices';
import {
  discordConfig,
  discordInstallUrl,
  exchangeDiscordCode,
  sendDiscord,
} from './discord';

const DISCORD_TEST_COOLDOWN_MS = 10_000;
const DISCORD_TEST_MESSAGE =
  'Your 1694 notifications are connected. Votes by DReps you follow will arrive here.';

const followedVote = "'followed-drep-vote'";

const digest = (text: string) =>
  createHash('sha256').update(text).digest('hex');
const rollback = z.object({
  type: z.literal('input.rollback'),
  payload: z.object({
    blockHash: z.string().regex(/^(?:[a-f0-9]{64})?$/),
    slotNumber: z.number().int().nonnegative().safe(),
  }),
});
const telegramUpdate = z.object({
  message: z.object({
    text: z.string(),
    chat: z.object({ id: z.number().int().safe(), type: z.literal('private') }),
    from: z.object({ id: z.number().int().safe(), is_bot: z.literal(false) }),
  }),
});

@Injectable()
export class AdderNotifications {
  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    @Inject(RuntimeConfigService)
    private readonly runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
    // Explicit token: a Pick<> type emits Object, which Nest cannot resolve.
    @Inject(VotingCenterNotices)
    private readonly notices: Pick<VotingCenterNotices, 'rollback'>,
  ) {
    this.telegram = new ChatDelivery(db, 'telegram');
    this.discord = new ChatDelivery(db, 'discord');
  }

  private readonly telegram: ChatDelivery;
  private readonly discord: ChatDelivery;

  enabled() {
    return this.runtimeConfig.isEnabled('adder-notifications');
  }

  private requireEnabled() {
    if (!this.enabled())
      throw new ServiceUnavailableException(
        'Notification proof of concept is disabled',
      );
  }

  async ingest(deliveryId: string, input: unknown) {
    this.requireEnabled();
    if (!/^[\w.-]{1,200}$/.test(deliveryId))
      throw new BadRequestException('Invalid Adder delivery ID');
    const network = Number(this.config.get<string>('ADDER_NETWORK_MAGIC'));
    if (!Number.isSafeInteger(network) || network < 0)
      throw new ServiceUnavailableException('Adder network is not configured');
    let votes: ReturnType<typeof parseAdderGovernance>;
    let point: z.infer<typeof rollback>['payload'] | undefined;
    try {
      if (
        z.object({ type: z.string() }).parse(input).type === 'input.rollback'
      ) {
        point = rollback.parse(input).payload;
        if (!point.blockHash && point.slotNumber !== 0)
          throw new Error('Invalid origin');
        votes = [];
      } else {
        votes = parseAdderGovernance(input, network);
      }
      // Canonicalize from the full identifier, preserving key-vs-script distinction.
      votes = votes.map((vote) => ({
        ...vote,
        drepId: canonicalSubscribedDrep(vote.drepId),
      }));
    } catch {
      throw new BadRequestException('Invalid Adder event');
    }
    const payloadDigest = digest(JSON.stringify(input));
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const previous: { digest: string }[] = await db.query(
        'SELECT digest FROM notification_adder_delivery WHERE id = $1',
        [deliveryId],
      );
      if (previous.length) {
        if (previous[0].digest !== payloadDigest)
          throw new BadRequestException('Adder delivery ID was reused');
        return;
      }
      this.requireEnabled();
      await db.query(
        'INSERT INTO notification_adder_delivery (id, digest) VALUES ($1, $2)',
        [deliveryId, payloadDigest],
      );
      if (point) {
        // Telegram messages already accepted by Telegram cannot be recalled here.
        const removed: { id: string; action_id: string }[] = await db.query(
          'SELECT id, action_id FROM notification_adder_vote WHERE slot > $1 OR (slot = $1 AND block_hash <> $2)',
          [point.slotNumber, point.blockHash],
        );
        await db.query(
          `DELETE FROM notification WHERE "dedupeKey" IN (
          SELECT 'adder:' || id FROM notification_adder_vote
          WHERE slot > $1 OR (slot = $1 AND block_hash <> $2))`,
          [point.slotNumber, point.blockHash],
        );
        await db.query(
          'DELETE FROM notification_adder_vote WHERE slot > $1 OR (slot = $1 AND block_hash <> $2)',
          [point.slotNumber, point.blockHash],
        );
        // Delegator notices for a removed vote go too (id is block:tx:drep:action).
        const removedVotes = new Map(
          removed.map((vote) => {
            const txId = vote.id.split(':')[1];
            return [
              `${txId}:${vote.action_id}`,
              { txId, actionId: vote.action_id },
            ];
          }),
        );
        for (const { txId, actionId } of removedVotes.values())
          await this.notices.rollback(
            { kind: 'VoteRolledBack', txId, actionId },
            db,
          );
      }
      const projected = new Map(
        votes.map((vote) => {
          const id = `${vote.blockHash}:${vote.txId}:${vote.drepId}:${vote.actionId}`;
          const message = `${vote.drepId} voted ${vote.vote} on ${vote.actionId}.`;
          return [id, { ...vote, id, message }] as const;
        }),
      );
      if (!projected.size) return;
      const all = [...projected.values()];
      // One statement per table keeps the global lock short for multi-vote transactions.
      const inserted: { id: string }[] = await db.query(
        `INSERT INTO notification_adder_vote (id, block_hash, slot, drep, action_id, vote, block_at)
        SELECT * FROM unnest($1::text[], $2::text[], $3::bigint[], $4::text[], $5::text[], $6::text[], $7::timestamptz[])
        ON CONFLICT DO NOTHING RETURNING id`,
        [
          all.map((vote) => vote.id),
          all.map((vote) => vote.blockHash),
          all.map((vote) => vote.slot),
          all.map((vote) => vote.drepId),
          all.map((vote) => vote.actionId),
          all.map((vote) => vote.vote),
          all.map((vote) => vote.at),
        ],
      );
      const fresh = inserted
        .map(({ id }) => projected.get(id))
        .filter((vote) => vote !== undefined);
      if (!fresh.length) return;
      const ids = fresh.map((vote) => vote.id);
      const dreps = fresh.map((vote) => vote.drepId);
      const messages = fresh.map((vote) => vote.message);
      await db.query(
        `INSERT INTO notification (recipient, "dedupeKey", title, message, "createdAt")
        SELECT s.recipient, 'adder:' || v.id, $5, v.message, v.at
        FROM unnest($1::text[], $2::text[], $3::text[], $4::timestamp[]) AS v(id, drep, message, at)
        JOIN notification_subscription s ON s.drep = v.drep
        WHERE ${preferenceAllows('s.recipient', followedVote, 'site')}
        ON CONFLICT (recipient, "dedupeKey") DO NOTHING`,
        [
          ids,
          dreps,
          messages,
          fresh.map((vote) => vote.at),
          'A DRep you follow voted',
        ],
      );
      await this.telegram.queue(db, ids, dreps, messages);
      // Without a full Discord configuration no worker sends or parks Discord jobs, so
      // queueing them would only grow the table.
      if (discordConfig(this.config))
        await this.discord.queue(db, ids, dreps, messages);
    });
  }

  /** The owner-facing actions of one registered chat channel. */
  adapter(channel: ChatChannel): ChatChannelAdapter<GovernanceIdentity> {
    return this.adapters[channel];
  }

  // Typed by the registry, so a new channel does not compile until it has an adapter.
  private readonly adapters: Record<
    ChatChannel,
    ChatChannelAdapter<GovernanceIdentity>
  > = {
    telegram: {
      status: (owner) => this.telegramStatus(owner),
      beginLink: (owner) => this.beginTelegramLink(owner),
      retry: (owner) => this.retryTelegram(owner),
      unlink: (owner) => this.unlinkTelegram(owner),
    },
    discord: {
      status: (owner) => this.discordStatus(owner),
      beginLink: (owner) => this.beginDiscordLink(owner),
      retry: (owner) => this.retryDiscord(owner),
      unlink: (owner) => this.unlinkDiscord(owner),
      test: (owner) => this.testDiscord(owner),
    },
  };

  async telegramStatus(owner: GovernanceIdentity) {
    return {
      enabled: this.enabled(),
      ...(await this.telegram.status(noticeRecipient(owner))),
    };
  }

  async retryTelegram(owner: GovernanceIdentity) {
    this.requireEnabled();
    return this.telegram.retry(noticeRecipient(owner));
  }

  async beginTelegramLink(owner: GovernanceIdentity) {
    this.requireEnabled();
    const bot = this.config.get<string>('NOTIFICATION_TELEGRAM_BOT_USERNAME');
    if (
      !bot ||
      !/^[a-zA-Z0-9_]{5,32}$/.test(bot) ||
      !this.config.get('NOTIFICATION_TELEGRAM_BOT_TOKEN') ||
      !this.config.get('NOTIFICATION_TELEGRAM_WEBHOOK_SECRET')
    ) {
      throw new ServiceUnavailableException('Telegram is not configured');
    }
    const token = randomBytes(24).toString('base64url');
    await this.telegram.begin(noticeRecipient(owner), digest(token));
    return { url: `https://t.me/${bot}?start=${token}`, expiresInSeconds: 600 };
  }

  unlinkTelegram(owner: GovernanceIdentity) {
    return this.telegram.unlink(noticeRecipient(owner));
  }

  async verifyTelegram(input: unknown) {
    this.requireEnabled();
    const parsed = telegramUpdate.safeParse(input);
    // Ignore non-private messages and unrelated bot updates without retry storms.
    if (!parsed.success) return;
    const { message } = parsed.data;
    if (message.from.id !== message.chat.id) return;
    const token = message.text.match(/^\/start ([A-Za-z0-9_-]{32})$/)?.[1];
    if (!token) return;
    await this.telegram.verify(digest(token), String(message.chat.id));
  }

  @Interval(5000)
  async deliverTelegram() {
    if (!this.enabled()) return;
    const token = this.config.get<string>('NOTIFICATION_TELEGRAM_BOT_TOKEN');
    if (!token) return;
    await this.telegram.deliver(
      () => this.enabled(),
      async (chatId, text) => {
        const response = await fetch(
          `https://api.telegram.org/bot${token}/sendMessage`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chat_id: chatId, text }),
            signal: AbortSignal.timeout(CHAT_SEND_TIMEOUT_MS),
          },
        );
        const limited = await rateLimited(response);
        if (limited) return limited;
        const result: unknown = await response.json();
        return (
          response.ok &&
          z.object({ ok: z.literal(true) }).safeParse(result).success
        );
      },
    );
  }

  async discordStatus(owner: GovernanceIdentity) {
    const discord = this.enabled() ? discordConfig(this.config) : null;
    return {
      enabled: Boolean(discord),
      ...(await this.discord.status(noticeRecipient(owner))),
      invite: discord?.invite ?? null,
      install: discord ? discordInstallUrl(discord.clientId) : null,
    };
  }

  /**
   * Sends a test DM to the linked Discord user, so the person sees at once whether the bot
   * shares a server with them. Throttled per identity; never queued or retried.
   */
  async testDiscord(owner: GovernanceIdentity) {
    const discord = this.requireDiscord();
    const recipient = noticeRecipient(owner);
    const userId = await this.discord.destination(recipient);
    if (!userId) throw new ConflictException('Discord is not connected');
    const last = this.discordTests.get(recipient) ?? 0;
    if (Date.now() - last < DISCORD_TEST_COOLDOWN_MS)
      throw new HttpException('Wait before sending another test', 429);
    const started = Date.now();
    this.discordTests.set(recipient, started);
    setTimeout(() => {
      if (this.discordTests.get(recipient) === started)
        this.discordTests.delete(recipient);
    }, DISCORD_TEST_COOLDOWN_MS).unref();
    let delivered = false;
    try {
      // A rate-limited test message was not delivered.
      delivered =
        (await sendDiscord(discord.botToken, userId, DISCORD_TEST_MESSAGE)) ===
        true;
    } catch {
      // Never log Discord responses: they may echo request details.
    }
    return { delivered };
  }

  private readonly discordTests = new Map<string, number>();

  async retryDiscord(owner: GovernanceIdentity) {
    this.requireDiscord();
    return this.discord.retry(noticeRecipient(owner));
  }

  async beginDiscordLink(owner: GovernanceIdentity) {
    const discord = this.requireDiscord();
    const state = randomBytes(24).toString('base64url');
    await this.discord.begin(noticeRecipient(owner), digest(state));
    const url = new URL('https://discord.com/oauth2/authorize');
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: discord.clientId,
      scope: 'identify',
      redirect_uri: discord.redirectUri,
      state,
      prompt: 'consent',
    }).toString();
    return {
      url: url.href,
      expiresInSeconds: 600,
      invite: discord.invite ?? null,
      install: discordInstallUrl(discord.clientId),
    };
  }

  unlinkDiscord(owner: GovernanceIdentity) {
    return this.discord.unlink(noticeRecipient(owner));
  }

  /**
   * Finishes the OAuth2 consent started by `beginDiscordLink`. The state must be unexpired,
   * unused and issued to this same governance identity. Only the Discord user ID is kept.
   */
  async completeDiscordLink(
    owner: GovernanceIdentity,
    code: unknown,
    state: unknown,
  ): Promise<boolean> {
    const discord = this.requireDiscord();
    if (
      typeof code !== 'string' ||
      typeof state !== 'string' ||
      !/^[A-Za-z0-9]{1,128}$/.test(code) ||
      !/^[A-Za-z0-9_-]{32}$/.test(state)
    )
      return false;
    const recipient = noticeRecipient(owner);
    // Consume the state first so a code can never be replayed against a second link.
    const marker = await this.discord.consume(recipient, digest(state));
    if (!marker) return false;
    const userId = await exchangeDiscordCode(discord, code);
    if (!userId) return false;
    return this.discord.verify(marker, userId, recipient);
  }

  @Interval(5000)
  async deliverDiscord() {
    if (!this.enabled()) return;
    const discord = discordConfig(this.config);
    if (!discord) return;
    await this.discord.deliver(
      () => this.enabled(),
      (userId, text) => sendDiscord(discord.botToken, userId, text),
    );
  }

  private requireDiscord() {
    this.requireEnabled();
    const discord = discordConfig(this.config);
    if (!discord)
      throw new ServiceUnavailableException('Discord is not configured');
    return discord;
  }
}
