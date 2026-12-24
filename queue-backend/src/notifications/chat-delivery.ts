import { Logger } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { isChatPaused, pauseChat } from './chat-pause';
import { CHAT_CHANNELS, type ChatChannel } from './shared/chat-channels';
import { chatNotice } from './shared/chat-text';
import type { MessageLocale } from './shared/message-locale';
import type { NoticeContent } from './shared/notice-content';
import {
  CHAT_CLAIM_SECONDS,
  CHAT_MAX_ATTEMPTS,
  CHAT_SEND_TIMEOUT_MS,
  NOTIFICATION_TRY_LOCK,
} from './shared/notification-lock';
import { preferenceAllows } from './shared/preference-allows';
import { isRateLimited, type RateLimited } from './shared/rate-limited';

type ChatJob = {
  id: string;
  destination: string;
  /** English, sent when the notice has no content or its kind is unknown here. */
  message: string;
  content: NoticeContent | null;
  locale: MessageLocale | null;
  attempts: number;
};

/**
 * Resolves true only when the remote service accepted the message, false when it refused
 * it, or `{ retryAfterMs }` when it rate-limited the request (HTTP 429). Rejects when the
 * service could not be reached.
 */
export type ChatSend = (
  destination: string,
  message: string,
  job: { id: string; locale: MessageLocale },
) => Promise<boolean | RateLimited>;

/** Per-channel throughput: jobs claimed per tick and sends started per second. */
export type ChatPace = {
  batch: number;
  perSecond: number;
  /** How long a claim lasts, and how much of it is kept free for the last send to finish. */
  leaseSeconds?: number;
  reserveMs?: number;
};

// Kept below each provider's published bot limits. Telegram allows about 30 messages a
// second overall and one a second per chat; Discord allows 50 requests a second
// globally and each DM costs two requests (open channel, post message). A batch holds
// at most one job per destination, so no chat receives two messages in one batch.
export const CHAT_PACE: Record<ChatChannel, ChatPace> = {
  telegram: { batch: 100, perSecond: 20 },
  discord: { batch: 40, perSecond: 8 },
  // Signal publishes no limits and challenges accounts that send in bursts: a few messages
  // a second, and its rate-limit replies pause the channel for the delay they name.
  signal: { batch: 50, perSecond: 4 },
  // Each message is an SMTP session of its own, which may take many times a chat's one call.
  email: { batch: 50, perSecond: 4, leaseSeconds: 120, reserveMs: 60_000 },
  // Push services publish no overall limit; each message is one request.
  push: { batch: 200, perSecond: 40 },
};

// A send may start only while its lease still covers it plus a full timeout (Discord
// makes two timed calls per send), so a live send is never claimed twice.
const RESERVE_MS = 3 * CHAT_SEND_TIMEOUT_MS;

const delegatedVote = "'delegated-drep-vote'";
// How long a followed-vote message waits for the delegator notice about the same vote,
// which is written a tick later and says more. Counted from when the message was due.
const FOLLOWED_VOTE_HOLD_SECONDS = 120;

/** Messages a channel holds back to send several as one. */
export type ChatDigests = {
  /** SQL: the job `j` must not go out on its own yet. */
  waits: (j: string) => string;
  /** Puts what is due under summary jobs; runs under the lock, before a batch is claimed. */
  fold: (db: EntityManager) => Promise<void>;
};

const noDigests: ChatDigests = {
  waits: () => 'false',
  fold: async () => {},
};

/** Why a run sent nothing although nothing went wrong. */
export type SkipReason =
  'switched-off' | 'not-configured' | 'rate-limited' | 'nothing-due' | 'busy';

/** What became of one claimed batch, in counts only: every dashboard user sees it. */
export type ChatRun = {
  sent: number;
  /** Refused by the provider, or it could not be reached; tried again later. */
  retrying: number;
  /** Used up the last attempt; its owner can retry it from notification settings. */
  parked: number;
  /** How many of the two above could not reach the provider. */
  unreachable: number;
  /** Handed back untried: no time left, switched off or rate-limited. */
  returned: number;
  reason?: 'rate-limited' | 'switched-off';
};

/** SQL: another job `k` of the same chat, matching `kState`, tells what `j` would. */
export function coveredBy(
  { job, destination }: (typeof CHAT_CHANNELS)[ChatChannel],
  j: string,
  kState: string,
) {
  return `EXISTS (SELECT 1 FROM ${job} k
      WHERE k.${destination} = ${j}.${destination} AND k.id <> ${j}.id AND (${kState})
      AND (((k.sent_at IS NOT NULL OR k.id < ${j}.id) AND (k.event_id = ${j}.event_id
          OR (k.notice_key = ${j}.notice_key AND k.message = ${j}.message)))
        OR (k.notice_key = 'drep-vote:' || split_part(${j}.event_id, ':', 2) || ':' || split_part(${j}.event_id, ':', 4)
          AND NOT EXISTS (SELECT 1 FROM notification_adder_vote v
            JOIN notification_adder_vote o ON o.slot = v.slot AND o.action_id = v.action_id AND o.drep <> v.drep
            WHERE v.id = ${j}.event_id AND split_part(o.id, ':', 2) = split_part(v.id, ':', 2)))))`;
}

/** Sends the messages owed on one chat channel (#810). The job table is the record. */
export class ChatDelivery {
  private readonly logger: Logger;
  private readonly table: (typeof CHAT_CHANNELS)[ChatChannel];
  private readonly leaseSeconds: number;
  private readonly sendWindowMs: number;

  constructor(
    private readonly db: DataSource,
    readonly channel: ChatChannel,
    private readonly origin?: string,
    private readonly pace: ChatPace = CHAT_PACE[channel],
    private readonly digests: ChatDigests = noDigests,
  ) {
    this.table = CHAT_CHANNELS[channel];
    this.logger = new Logger(`${this.table.label}Delivery`);
    this.leaseSeconds = pace.leaseSeconds ?? CHAT_CLAIM_SECONDS;
    this.sendWindowMs =
      this.leaseSeconds * 1000 - (pace.reserveMs ?? RESERVE_MS);
  }

  /**
   * Claims up to one batch of due jobs (one per destination) and sends them paced within
   * the provider's limits. The whole batch is tried before the caller learns of a failure;
   * only a 429, the end of the lease or the off switch hands the rest back.
   */
  async deliver(
    enabled: () => boolean,
    send: ChatSend,
  ): Promise<ChatRun | { skipped: SkipReason }> {
    const started = Date.now();
    const jobs = await this.claim(enabled);
    if (!Array.isArray(jobs)) return jobs;
    const run: ChatRun = {
      sent: 0,
      retrying: 0,
      parked: 0,
      unreachable: 0,
      returned: 0,
    };
    // Each send is due a gap after the last, or now when late: a slow claim or send must not
    // let a burst catch up.
    let due = 0;
    const gap = 1000 / this.pace.perSecond;
    for (let i = 0; i < jobs.length; i++) {
      due = Math.max(due + gap, Date.now());
      await sleep(due - Date.now());
      const on = enabled();
      if (!on || Date.now() - started > this.sendWindowMs) {
        await this.release(jobs.slice(i));
        run.returned = jobs.length - i;
        if (!on) run.reason = 'switched-off';
        break;
      }
      const limited = await this.send(send, jobs[i], run);
      if (limited) {
        this.logger.warn(
          `${this.table.label} rate limited; pausing ${limited.retryAfterMs}ms`,
        );
        // First the pause, so no other pod claims a job handed back here.
        await pauseChat(this.db, this.channel, limited.retryAfterMs);
        await this.release(jobs.slice(i));
        run.returned = jobs.length - i;
        run.reason = 'rate-limited';
        break;
      }
    }
    return run;
  }

  // Several identities (a DRep and a delegator role, or two wallets) may link the same
  // chat. Drops every unsent job that would tell a chat something it was already told or
  // is about to be: the same vote, the same notice (compared by its
  // stored English text, whatever language each is sent in), or a followed vote
  // that a delegator notice covers. That notice's key (`voteKey`) names no DRep, so it
  // covers nothing when another DRep voted on the action in the same transaction.
  // A job is only dropped once the job covering it was sent; while that one is still
  // pending, claim() skips the repeat instead, so it goes out if the other one parks.
  private dropRepeats(db: EntityManager) {
    const { job } = this.table;
    return db.query(
      `DELETE FROM ${job} j WHERE j.sent_at IS NULL
      AND (j.claimed_until IS NULL OR j.claimed_until <= now())
      AND ${coveredBy(this.table, 'j', 'k.sent_at IS NOT NULL')}`,
    );
  }

  // A short transaction under the shared lock: drop jobs whose destination or
  // subscription is gone and repeats of another job, then lease a batch with at most one job per destination.
  // Attempts count at claim time, so a worker that dies mid-send still moves its jobs
  // towards parking.
  private async claim(
    enabled: () => boolean,
  ): Promise<ChatJob[] | { skipped: SkipReason }> {
    const { job, link, destination } = this.table;
    return this.db.transaction(async (db) => {
      // Skip busy runs across processes rather than accumulating pool waiters.
      const locks: { acquired: boolean }[] = await db.query(
        NOTIFICATION_TRY_LOCK,
      );
      if (!locks[0].acquired) return { skipped: 'busy' };
      if (!enabled()) return { skipped: 'switched-off' };
      if (await isChatPaused(db, this.channel))
        return { skipped: 'rate-limited' };
      await this.digests.fold(db);
      // Vote jobs need the subscription that queued them; notice jobs only the link.
      await db.query(`DELETE FROM ${job} j WHERE sent_at IS NULL AND (CASE
        WHEN j.event_id IS NOT NULL THEN NOT EXISTS (
          SELECT 1 FROM ${link} l
          JOIN notification_subscription s ON s.recipient = l.recipient
          JOIN notification_adder_vote v ON v.drep = s.drep
          WHERE l.recipient = j.recipient AND l.${destination} = j.${destination} AND v.id = j.event_id)
        ELSE NOT EXISTS (
          SELECT 1 FROM ${link} l
          WHERE l.recipient = j.recipient AND l.${destination} = j.${destination})
        END)`);
      await this.dropRepeats(db);
      if (!enabled()) return { skipped: 'switched-off' };
      // One batch is in flight per channel across processes, so provider limits hold
      // however many processes deliver. Take the oldest due job of each destination
      // over the whole queue, so one long chat queue never shrinks the batch; the
      // try-lock serialises claims and the update re-checks each row it leases.
      const jobs: ChatJob[] = await db.query(
        `WITH picked AS (SELECT id FROM (SELECT DISTINCT ON (${destination}) id
          FROM ${job} due WHERE sent_at IS NULL AND next_attempt_at <= now()
          AND attempts < $1 AND (claimed_until IS NULL OR claimed_until <= now())
          AND NOT EXISTS (SELECT 1 FROM ${job} live
            WHERE live.sent_at IS NULL AND live.claimed_until > now())
          AND NOT ${coveredBy(this.table, 'due', `k.sent_at IS NULL AND k.attempts < $1 AND NOT ${this.digests.waits('k')}`)}
          AND NOT ${this.digests.waits('due')}
          AND NOT (due.next_attempt_at > now() - ($4 * interval '1 second')
            AND EXISTS (SELECT 1 FROM notification_adder_vote v
              WHERE v.id = due.event_id AND v.delegators_done_at IS NULL)
            AND EXISTS (SELECT 1 FROM ${link} l
              JOIN notification_recipient r ON r.recipient = l.recipient AND r.role = 'delegator'
              WHERE l.${destination} = due.${destination}
              AND ${preferenceAllows('l.recipient', delegatedVote, this.channel)}))
          ORDER BY ${destination}, id) first ORDER BY id LIMIT $3),
        claimed AS (UPDATE ${job} j
          SET attempts = attempts + 1, claimed_until = now() + ($2 * interval '1 second')
          FROM picked WHERE j.id = picked.id AND j.sent_at IS NULL AND j.attempts < $1
          AND (j.claimed_until IS NULL OR j.claimed_until <= now())
          RETURNING j.id, j.${destination} AS destination, j.message, j.content, j.attempts,
            (SELECT r.locale FROM notification_recipient r WHERE r.recipient = j.recipient) AS locale)
        SELECT id, destination, message, content, locale, attempts FROM claimed ORDER BY id`,
        [
          CHAT_MAX_ATTEMPTS,
          this.leaseSeconds,
          this.pace.batch,
          FOLLOWED_VOTE_HOLD_SECONDS,
        ],
      );
      return jobs.length ? jobs : { skipped: 'nothing-due' };
    });
  }

  // Returns leases that never reached the remote service, undoing their attempt. Only
  // this worker's live lease is released, never one reclaimed or cancelled elsewhere.
  private async release(jobs: ChatJob[]) {
    if (!jobs.length) return;
    await this.db.query(
      `UPDATE ${this.table.job} j
       SET attempts = j.attempts - 1, claimed_until = NULL
       FROM unnest($1::bigint[], $2::int[]) AS r(id, attempts)
       WHERE j.id = r.id AND j.attempts = r.attempts AND j.sent_at IS NULL
         AND j.claimed_until > now()`,
      [jobs.map((j) => j.id), jobs.map((j) => j.attempts)],
    );
  }

  /** The message in the recipient's language, chosen when it is sent. */
  private text({ id, content, locale, message }: ChatJob) {
    if (!content) return message;
    try {
      return chatNotice(content, locale ?? 'en', this.channel, this.origin);
    } catch {
      this.logger.warn(
        `${this.table.label} job ${id}: no ${locale ?? 'en'} wording for ${content.kind}; sending the stored English`,
      );
      return message;
    }
  }

  // Runs with no transaction or lock held. Unsubscribe and unlink cancel jobs while a
  // send is in flight; the result then finds no row. The attempt number is the claim
  // token, so a result that arrives after the lease passed to another worker is ignored.
  // A 429 is returned to the caller, which releases this job without spending the attempt.
  private async send(
    send: ChatSend,
    job: ChatJob,
    run: ChatRun,
  ): Promise<RateLimited | undefined> {
    const { job: table, label } = this.table;
    let delivered = false;
    try {
      const result = await send(job.destination, this.text(job), {
        id: job.id,
        locale: job.locale ?? 'en',
      });
      if (isRateLimited(result)) return result;
      delivered = result;
    } catch {
      // Never persist or log response bodies or request URLs: they may contain credentials.
      run.unreachable++;
    }
    if (delivered) {
      run.sent++;
      await this.db.query(
        `UPDATE ${table} SET sent_at = now(), last_error = NULL, claimed_until = NULL
        WHERE id = $1 AND attempts = $2 AND sent_at IS NULL`,
        [job.id, job.attempts],
      );
      return;
    }
    const failed: { id: string }[] = await this.db.query(
      `WITH failed AS (UPDATE ${table}
      SET last_error = $4, claimed_until = NULL,
      next_attempt_at = now() + ($3 * interval '1 second')
      WHERE id = $1 AND attempts = $2 AND sent_at IS NULL RETURNING id)
      SELECT id FROM failed`,
      [
        job.id,
        job.attempts,
        Math.min(3600, 5 * 2 ** (job.attempts - 1)),
        `${label} delivery failed`,
      ],
    );
    if (!failed.length) return;
    if (job.attempts >= CHAT_MAX_ATTEMPTS) {
      run.parked++;
      this.logger.error(
        `${label} job ${job.id} parked after ${job.attempts} failed attempts`,
      );
    } else {
      run.retrying++;
      this.logger.warn(
        `${label} job ${job.id} failed (attempt ${job.attempts}/${CHAT_MAX_ATTEMPTS})`,
      );
    }
  }
}

const sleep = (ms: number) =>
  ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : undefined;
