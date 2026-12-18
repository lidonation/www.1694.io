import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import {
  Inject,
  BadRequestException,
  Injectable,
  Logger,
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
  NOTIFICATION_LOCK,
  NOTIFICATION_TRY_LOCK,
  TELEGRAM_CLAIM_SECONDS,
  TELEGRAM_MAX_ATTEMPTS,
  TELEGRAM_SEND_TIMEOUT_MS,
} from './notification-lock';

type TelegramJob = {
  id: string;
  chat_id: string;
  message: string;
  attempts: number;
};
// A claimed job counts as pending until its lease ends, even on its final attempt.
const claimed = 'claimed_until > now()';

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
  private readonly logger = new Logger(AdderNotifications.name);

  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    @Inject(RuntimeConfigService)
    private readonly runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {}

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
        `INSERT INTO notification_adder_vote (id, block_hash, slot, drep, action_id, vote)
        SELECT * FROM unnest($1::text[], $2::text[], $3::bigint[], $4::text[], $5::text[], $6::text[])
        ON CONFLICT DO NOTHING RETURNING id`,
        [
          all.map((vote) => vote.id),
          all.map((vote) => vote.blockHash),
          all.map((vote) => vote.slot),
          all.map((vote) => vote.drepId),
          all.map((vote) => vote.actionId),
          all.map((vote) => vote.vote),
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
      await db.query(
        `INSERT INTO notification_telegram_job (recipient, event_id, chat_id, message)
        SELECT s.recipient, v.id, t.chat_id, v.message
        FROM unnest($1::text[], $2::text[], $3::text[]) AS v(id, drep, message)
        JOIN notification_subscription s ON s.drep = v.drep
        JOIN notification_telegram_link t ON t.recipient = s.recipient
        WHERE t.chat_id IS NOT NULL
        AND ${preferenceAllows('s.recipient', followedVote, 'telegram')}
        ON CONFLICT DO NOTHING`,
        [ids, dreps, messages],
      );
    });
  }

  async telegramStatus(owner: GovernanceIdentity) {
    const rows: { chat_id: string | null }[] = await this.db.query(
      'SELECT chat_id FROM notification_telegram_link WHERE recipient = $1',
      [noticeRecipient(owner)],
    );
    const counts: { pending: number; failed: number }[] = await this.db.query(
      `SELECT
      count(*) FILTER (WHERE sent_at IS NULL AND (attempts < $2 OR ${claimed}))::int AS pending,
      count(*) FILTER (WHERE sent_at IS NULL AND attempts >= $2 AND NOT coalesce(${claimed}, false))::int AS failed
      FROM notification_telegram_job WHERE recipient = $1`,
      [noticeRecipient(owner), TELEGRAM_MAX_ATTEMPTS],
    );
    return {
      enabled: this.enabled(),
      connected: Boolean(rows[0]?.chat_id),
      pending: counts[0]?.pending ?? 0,
      failed: counts[0]?.failed ?? 0,
    };
  }

  async retryTelegram(owner: GovernanceIdentity) {
    this.requireEnabled();
    const jobs: { id: string }[] = await this.db.query(
      `WITH retried AS (UPDATE notification_telegram_job
      SET attempts = 0, last_error = NULL, next_attempt_at = now(), claimed_until = NULL
      WHERE recipient = $1 AND sent_at IS NULL AND attempts >= $2
      AND NOT coalesce(${claimed}, false) RETURNING id) SELECT id FROM retried`,
      [noticeRecipient(owner), TELEGRAM_MAX_ATTEMPTS],
    );
    return { retried: jobs.length };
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
    await this.db.query(
      `INSERT INTO notification_telegram_link (recipient, token_hash, expires_at)
      VALUES ($1,$2,now() + interval '10 minutes') ON CONFLICT (recipient)
      DO UPDATE SET token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at`,
      [noticeRecipient(owner), digest(token)],
    );
    return { url: `https://t.me/${bot}?start=${token}`, expiresInSeconds: 600 };
  }

  async unlinkTelegram(owner: GovernanceIdentity) {
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      await db.query(
        'DELETE FROM notification_telegram_job WHERE recipient = $1 AND sent_at IS NULL',
        [noticeRecipient(owner)],
      );
      await db.query(
        'DELETE FROM notification_telegram_link WHERE recipient = $1',
        [noticeRecipient(owner)],
      );
    });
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
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const links: { recipient: string }[] = await db.query(
        `WITH linked AS (UPDATE notification_telegram_link
        SET chat_id = $1, token_hash = NULL, expires_at = NULL
        WHERE token_hash = $2 AND expires_at > now() RETURNING recipient) SELECT recipient FROM linked`,
        [String(message.chat.id), digest(token)],
      );
      if (links.length)
        await db.query(
          'DELETE FROM notification_telegram_job WHERE recipient = $1 AND chat_id <> $2 AND sent_at IS NULL',
          [links[0].recipient, String(message.chat.id)],
        );
    });
  }

  private delivering = false;

  @Interval(5000)
  async deliverTelegram() {
    if (!this.enabled() || this.delivering) return;
    const token = this.config.get<string>('NOTIFICATION_TELEGRAM_BOT_TOKEN');
    if (!token) return;
    this.delivering = true;
    try {
      const job = await this.claimTelegramJob();
      if (job) await this.sendTelegramJob(token, job);
    } finally {
      this.delivering = false;
    }
  }

  // A short transaction under the shared lock: drop jobs whose destination or
  // subscription is gone, then lease one job. The attempt counts at claim time, so a
  // worker that dies mid-send still moves the job towards parking.
  private async claimTelegramJob(): Promise<TelegramJob | undefined> {
    return this.db.transaction(async (db) => {
      // Skip busy ticks across processes rather than accumulating pool waiters.
      const locks: { acquired: boolean }[] = await db.query(
        NOTIFICATION_TRY_LOCK,
      );
      if (!locks[0].acquired || !this.enabled()) return undefined;
      await db.query(`DELETE FROM notification_telegram_job j WHERE sent_at IS NULL AND NOT EXISTS (
        SELECT 1 FROM notification_telegram_link t
        JOIN notification_subscription s ON s.recipient = t.recipient
        JOIN notification_adder_vote v ON v.drep = s.drep
        WHERE t.recipient = j.recipient AND t.chat_id = j.chat_id AND v.id = j.event_id)`);
      if (!this.enabled()) return undefined;
      const jobs: TelegramJob[] = await db.query(
        `WITH claimed AS (UPDATE notification_telegram_job
        SET attempts = attempts + 1, claimed_until = now() + ($2 * interval '1 second')
        WHERE id = (SELECT id FROM notification_telegram_job
          WHERE sent_at IS NULL AND next_attempt_at <= now() AND attempts < $1
          AND (claimed_until IS NULL OR claimed_until <= now())
          ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id, chat_id, message, attempts)
        SELECT id, chat_id, message, attempts FROM claimed`,
        [TELEGRAM_MAX_ATTEMPTS, TELEGRAM_CLAIM_SECONDS],
      );
      return jobs[0];
    });
  }

  // Runs with no transaction or lock held. Unsubscribe and unlink cancel jobs while a
  // send is in flight; the result then finds no row. The attempt number is the claim
  // token, so a result that arrives after the lease passed to another worker is ignored.
  private async sendTelegramJob(token: string, job: TelegramJob) {
    if (!this.enabled()) {
      // This lease has not reached Telegram. Release only this attempt, never
      // one that was reclaimed or cancelled by another worker.
      await this.db.query(
        `UPDATE notification_telegram_job
         SET attempts = attempts - 1, claimed_until = NULL
         WHERE id = $1 AND attempts = $2 AND sent_at IS NULL
           AND claimed_until > now()`,
        [job.id, job.attempts],
      );
      return;
    }
    let delivered = false;
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${token}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: job.chat_id, text: job.message }),
          signal: AbortSignal.timeout(TELEGRAM_SEND_TIMEOUT_MS),
        },
      );
      const result: unknown = await response.json();
      delivered =
        response.ok &&
        z.object({ ok: z.literal(true) }).safeParse(result).success;
    } catch {
      // Never persist or log response bodies or request URLs: they may contain credentials.
    }
    if (delivered) {
      await this.db.query(
        `UPDATE notification_telegram_job SET sent_at = now(), last_error = NULL, claimed_until = NULL
        WHERE id = $1 AND attempts = $2 AND sent_at IS NULL`,
        [job.id, job.attempts],
      );
      return;
    }
    const failed: { id: string }[] = await this.db.query(
      `WITH failed AS (UPDATE notification_telegram_job
      SET last_error = 'Telegram delivery failed', claimed_until = NULL,
      next_attempt_at = now() + ($3 * interval '1 second')
      WHERE id = $1 AND attempts = $2 AND sent_at IS NULL RETURNING id)
      SELECT id FROM failed`,
      [job.id, job.attempts, Math.min(3600, 5 * 2 ** (job.attempts - 1))],
    );
    if (!failed.length) return;
    if (job.attempts >= TELEGRAM_MAX_ATTEMPTS)
      this.logger.error(
        `Telegram job ${job.id} parked after ${job.attempts} failed attempts`,
      );
    else
      this.logger.warn(
        `Telegram job ${job.id} failed (attempt ${job.attempts}/${TELEGRAM_MAX_ATTEMPTS})`,
      );
  }
}
