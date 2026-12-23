import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import {
  Inject,
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  Optional,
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
import {
  CHAT_SEND_TIMEOUT_MS,
  NOTIFICATION_LOCK,
  SIGNAL_RECEIVE_LOCK,
} from './notification-lock';
import { ChatDelivery, rateLimited } from './chat-delivery';
import {
  CHAT_CHANNELS,
  type ChatChannel,
  type ChatChannelAdapter,
} from './chat-channels';
import { siteOrigin } from './site-origin';
import { noVoteLabels, VoteLabels, type VoteLabelReader } from './vote-labels';
import { chatText } from './chat-text';
import {
  followedVoteNotice,
  VotingCenterNotices,
} from './voting-center-notices';
import { fixedNoticeText } from './notice-content';
import {
  notificationLocale,
  rememberNotificationLocale,
} from './notification-locale';
import type { MessageLocale } from '../entity-messages/entity-message.contract';
import {
  discordConfig,
  discordInstallUrl,
  exchangeDiscordCode,
  sendDiscord,
} from './discord';
import {
  receiveSignal,
  sendSignal,
  signalChatUrl,
  signalCodeIn,
  signalConfig,
  signalLinkCode,
} from './signal';
import { outboundFetch } from '../common/http/shared/http-client';

const CHAT_TEST_COOLDOWN_MS = 10_000;
const LINK_SECONDS = 600;

const followedVote = "'followed-drep-vote'";
/** Votes told per run; a busy block drains over the next ticks. */
export const FOLLOWER_BATCH = 50;
/** Batches one tick drains before yielding, so a busy block is told within a tick. */
const FOLLOWER_ROUNDS = 10;
type PendingVote = {
  id: string;
  drep: string;
  actionId: string;
  vote: string;
  at: Date;
};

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
    @Optional()
    @Inject(VoteLabels)
    private readonly labels: VoteLabelReader = noVoteLabels,
  ) {
    const delivery = (channel: ChatChannel) =>
      new ChatDelivery(db, channel, undefined, siteOrigin(config));
    this.telegram = delivery('telegram');
    this.discord = delivery('discord');
    this.signal = delivery('signal');
  }

  private readonly telegram: ChatDelivery;
  private readonly discord: ChatDelivery;
  private readonly signal: ChatDelivery;
  private receiving = false;
  private notifying = false;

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
    let fresh = false;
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
          return [id, { ...vote, id }] as const;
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
      fresh = inserted.length > 0;
    });
    // Names and titles are read outside the transaction; the worker retries anything left.
    if (fresh)
      await this.notifyFollowers().catch(() => {
        // Accepted votes are stored; the worker tells followers on its next tick.
      });
  }

  /**
   * Tells followers about stored votes not yet notified, oldest first, naming the DRep
   * and the action. The labels are read with no lock held; the notices and the done
   * mark are written together, so a vote is notified once.
   */
  async notifyFollowers(): Promise<number> {
    if (!this.enabled()) return 0;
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
    });
    return pending.length;
  }

  @Interval(15_000)
  async notifyFollowersTick() {
    if (this.notifying) return;
    this.notifying = true;
    try {
      for (let round = 0; round < FOLLOWER_ROUNDS; round++)
        if ((await this.notifyFollowers()) < FOLLOWER_BATCH) break;
    } catch {
      // The votes stay pending for the next tick.
    } finally {
      this.notifying = false;
    }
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
      beginLink: (owner, locale) => this.beginTelegramLink(owner, locale),
      retry: (owner) => this.retryTelegram(owner),
      unlink: (owner) => this.unlinkTelegram(owner),
    },
    discord: {
      status: (owner) => this.discordStatus(owner),
      beginLink: (owner, locale) => this.beginDiscordLink(owner, locale),
      retry: (owner) => this.retryDiscord(owner),
      unlink: (owner) => this.unlinkDiscord(owner),
      test: (owner) => this.testDiscord(owner),
    },
    signal: {
      status: (owner) => this.signalStatus(owner),
      beginLink: (owner, locale) => this.beginSignalLink(owner, locale),
      retry: (owner) => this.retrySignal(owner),
      unlink: (owner) => this.unlinkSignal(owner),
      test: (owner) => this.testSignal(owner),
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

  async beginTelegramLink(owner: GovernanceIdentity, locale?: MessageLocale) {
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
    await rememberNotificationLocale(this.db, owner, locale);
    return {
      url: `https://t.me/${bot}?start=${token}`,
      expiresInSeconds: LINK_SECONDS,
    };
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
        const response = await outboundFetch(
          `https://api.telegram.org/bot${token}/sendMessage`,
          {
            upstream: 'notifications',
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
    return this.liveTest(this.discord, owner, (userId, text) =>
      sendDiscord(discord.botToken, userId, text),
    );
  }

  /**
   * Sends one test message to the linked destination of `owner` on `delivery`. Throttled
   * per channel and identity; never queued or retried.
   */
  private async liveTest(
    delivery: ChatDelivery,
    owner: GovernanceIdentity,
    send: (destination: string, text: string) => Promise<unknown>,
  ) {
    const recipient = noticeRecipient(owner);
    const destination = await delivery.destination(recipient);
    if (!destination)
      throw new ConflictException(
        `${CHAT_CHANNELS[delivery.channel].label} is not connected`,
      );
    const text = await this.fixedText('chatTest', recipient);
    const key = `${delivery.channel}:${recipient}`;
    const last = this.chatTests.get(key) ?? 0;
    if (Date.now() - last < CHAT_TEST_COOLDOWN_MS)
      throw new HttpException('Wait before sending another test', 429);
    const started = Date.now();
    this.chatTests.set(key, started);
    setTimeout(() => {
      if (this.chatTests.get(key) === started) this.chatTests.delete(key);
    }, CHAT_TEST_COOLDOWN_MS).unref();
    let delivered = false;
    try {
      // A rate-limited test message was not delivered.
      delivered = (await send(destination, text)) === true;
    } catch {
      // Never log provider responses: they may echo request details.
    }
    return { delivered };
  }

  private async fixedText(key: 'chatTest' | 'signalLinked', recipient: string) {
    return fixedNoticeText(
      key,
      (await notificationLocale(this.db, recipient)) ?? 'en',
    );
  }

  private readonly chatTests = new Map<string, number>();

  async retryDiscord(owner: GovernanceIdentity) {
    this.requireDiscord();
    return this.discord.retry(noticeRecipient(owner));
  }

  async beginDiscordLink(owner: GovernanceIdentity, locale?: MessageLocale) {
    const discord = this.requireDiscord();
    const state = randomBytes(24).toString('base64url');
    await this.discord.begin(noticeRecipient(owner), digest(state));
    await rememberNotificationLocale(this.db, owner, locale);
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
      expiresInSeconds: LINK_SECONDS,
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
    return (await this.discord.verify(marker, userId, recipient)) !== null;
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

  async signalStatus(owner: GovernanceIdentity) {
    const signal = this.enabled() ? signalConfig(this.config) : null;
    return {
      enabled: Boolean(signal),
      ...(await this.signal.status(noticeRecipient(owner))),
    };
  }

  /**
   * Issues a one-time code that the person sends to the 1694 number from the Signal account
   * to link. Only its hash is stored; an earlier code for the same identity stops working.
   */
  async beginSignalLink(owner: GovernanceIdentity, locale?: MessageLocale) {
    const signal = this.requireSignal();
    const code = signalLinkCode();
    await this.signal.begin(noticeRecipient(owner), digest(code));
    await rememberNotificationLocale(this.db, owner, locale);
    return {
      url: signalChatUrl(signal.number),
      number: signal.number,
      code,
      expiresInSeconds: LINK_SECONDS,
    };
  }

  async retrySignal(owner: GovernanceIdentity) {
    this.requireSignal();
    return this.signal.retry(noticeRecipient(owner));
  }

  unlinkSignal(owner: GovernanceIdentity) {
    return this.signal.unlink(noticeRecipient(owner));
  }

  async testSignal(owner: GovernanceIdentity) {
    const signal = this.requireSignal();
    return this.liveTest(this.signal, owner, (account, text) =>
      sendSignal(signal, account, text),
    );
  }

  /**
   * Drains messages sent to the 1694 number and links the sender of each unexpired code.
   * One process receives at a time; anything that is not a code is dropped unread.
   */
  @Interval(3000)
  async receiveSignalTick() {
    if (this.receiving || !this.enabled()) return;
    const signal = signalConfig(this.config);
    if (!signal) return;
    this.receiving = true;
    try {
      // The lock only serialises draining; links are recorded after it is released so the
      // tick never holds two pooled connections. A drained message is gone from the daemon.
      const messages = await this.db.transaction(async (db) => {
        const locks: { acquired: boolean }[] =
          await db.query(SIGNAL_RECEIVE_LOCK);
        return locks[0]?.acquired ? receiveSignal(signal) : [];
      });
      for (const { from, text } of messages) {
        const code = signalCodeIn(text);
        if (!code) continue;
        try {
          const recipient = await this.signal.verify(digest(code), from);
          if (recipient)
            await sendSignal(
              signal,
              from,
              await this.fixedText('signalLinked', recipient),
            );
        } catch {
          // The person can ask for a new code; other messages are still handled.
        }
      }
    } catch {
      // Never log daemon responses; messages the daemon still holds wait for the next tick.
    } finally {
      this.receiving = false;
    }
  }

  @Interval(5000)
  async deliverSignal() {
    if (!this.enabled()) return;
    const signal = signalConfig(this.config);
    if (!signal) return;
    await this.signal.deliver(
      () => this.enabled(),
      (account, text) => sendSignal(signal, account, text),
    );
  }

  private requireSignal() {
    this.requireEnabled();
    const signal = signalConfig(this.config);
    if (!signal)
      throw new ServiceUnavailableException('Signal is not configured');
    return signal;
  }
}
