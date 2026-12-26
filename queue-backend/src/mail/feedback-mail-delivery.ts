import type { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes } from 'node:crypto';
import type { DataSource } from 'typeorm';
import { MailRefused, sendEntityMail } from './shared/entity-mail-transport';
import {
  feedbackMailActive,
  feedbackMailSettings,
  feedbackStopToken,
  MAX_CONFIRMATIONS,
  mailTokenDigest,
  type FeedbackMailHold,
  type FeedbackMailSettings,
} from './shared/feedback-mail';
import {
  feedbackStatusMail,
  feedbackVerificationMail,
} from './shared/feedback-mail-copy';

/** A status update holds a database connection while it sends; the pool of 10 serves every job. */
const CONCURRENT_SENDS = 4;

type Contact = { project: string; id: string; email: string };

/** Counts only: every dashboard user sees them. */
export type FeedbackMailRun = {
  sent: number;
  /** Confirmations the server turned down; the person can ask for another. */
  refused: number;
  /** Turned down on the only or last attempt. */
  parked: number;
  /** Could not reach the mail server. Never sent again: the server may have accepted them. */
  unreachable: number;
  /** Confirmations not sent because the address was written to in the last 20 minutes. */
  limited: number;
  /** Not sent because mail was switched off, or the person withdrew, after the message was claimed. */
  dropped: number;
};
type Outcome = keyof FeedbackMailRun;
type Send = () => Promise<Outcome | null>;

const link = (page: URL, action: 'confirm' | 'stop', token: string) => {
  const url = new URL(page);
  url.hash = new URLSearchParams({ action, token }).toString();
  return url.toString();
};

/** Sends confirmations and status updates for community feedback. */
export class FeedbackMailDelivery {
  constructor(
    private readonly db: Pick<DataSource, 'query' | 'transaction'>,
    private readonly config: ConfigService,
    private readonly switches: Parameters<typeof feedbackMailActive>[0],
  ) {}

  async send(): Promise<
    FeedbackMailRun | { skipped: FeedbackMailHold | 'nothing-due' }
  > {
    const settings = feedbackMailSettings(this.config, this.switches);
    if (typeof settings === 'string') return { skipped: settings };
    const run: FeedbackMailRun = {
      sent: 0,
      refused: 0,
      parked: 0,
      unreachable: 0,
      limited: 0,
      dropped: 0,
    };
    const failures: unknown[] = [];
    for (const step of [this.statusUpdates, this.confirmations]) {
      if (!feedbackMailActive(this.switches)) break;
      const sends = await step.call(this, settings);
      for (let i = 0; i < sends.length; i += CONCURRENT_SENDS) {
        // Wait for every message: one that fails must not end the job while others still send.
        for (const result of await Promise.allSettled(
          sends.slice(i, i + CONCURRENT_SENDS).map((send) => send()),
        )) {
          if (result.status === 'rejected') failures.push(result.reason);
          else if (result.value) run[result.value]++;
        }
      }
    }
    if (failures.length) throw failures[0];
    return Object.values(run).some(Boolean) ? run : { skipped: 'nothing-due' };
  }

  private async statusUpdates(settings: FeedbackMailSettings): Promise<Send[]> {
    // Commit the claim before SMTP: an ambiguous delivery is not safe to retry.
    const claimed: { id: string; action: 'close' | 'reopen' }[] =
      await this.db.query(
        `WITH batch AS (
        SELECT project, id, occurred_at, action FROM community_feedback_delivery
        WHERE project = $1 AND claimed_at IS NULL ORDER BY occurred_at LIMIT 10 FOR UPDATE SKIP LOCKED
      ), claimed AS (
        UPDATE community_feedback_delivery d SET claimed_at = statement_timestamp() FROM batch b
        WHERE (d.project, d.id, d.occurred_at, d.action) = (b.project, b.id, b.occurred_at, b.action)
        RETURNING d.id, d.action
      ) SELECT * FROM claimed`,
        [settings.project],
      );
    return claimed.map(
      ({ id, action }) =>
        () =>
          this.db.transaction(async (m): Promise<Outcome> => {
            const [recipient]: {
              email: string;
              iid: number;
              is_public: boolean;
            }[] = await m.query(
              `SELECT c.email, r.iid, r.is_public
        FROM community_feedback_contact c JOIN community_feedback_receipt r USING (project, id)
        WHERE c.project = $1 AND c.id = $2 AND c.expires_at > statement_timestamp() FOR SHARE OF c`,
              [settings.project, id],
            );
            if (!recipient) return 'dropped';
            const url = recipient.is_public
              ? `https://gitlab.2lovelaces.io/${settings.project}/-/work_items/${recipient.iid}`
              : null;
            const outcome = await this.deliver(
              settings,
              recipient.email,
              feedbackStatusMail(
                action,
                recipient.iid,
                url,
                this.stopLink(settings, settings.project, id),
              ),
            );
            // A status update gets one attempt.
            return outcome === 'refused' ? 'parked' : outcome;
          }),
    );
  }

  private async confirmations(settings: FeedbackMailSettings): Promise<Send[]> {
    const candidates: Contact[] = await this.db.query(
      `SELECT c.project, c.id, c.email FROM community_feedback_contact c
        JOIN community_feedback_receipt r USING (project, id)
        WHERE c.project = $1 AND c.queued AND c.verified_at IS NULL AND c.expires_at > statement_timestamp()
          AND r.state = 'confirmed' ORDER BY c.expires_at LIMIT 10`,
      [settings.project],
    );
    return candidates.map((contact) => async () => {
      const token = randomBytes(32).toString('hex');
      const claim = await this.claimConfirmation(settings, contact, token);
      if (!claim) return null;
      if (claim === 'limited') return claim;
      const outcome = await this.deliver(
        settings,
        contact.email,
        feedbackVerificationMail(
          link(settings.page, 'confirm', token),
          this.stopLink(settings, contact.project, contact.id),
        ),
      );
      return outcome === 'refused' && claim.attempts >= MAX_CONFIRMATIONS
        ? 'parked'
        : outcome;
    });
  }

  /** Null when another pod took it, it was withdrawn, or mail was switched off meanwhile. */
  private claimConfirmation(
    settings: FeedbackMailSettings,
    { project, id, email }: Contact,
    token: string,
  ) {
    return this.db.transaction(async (m) => {
      if (!feedbackMailActive(this.switches)) return null;
      const [claimed]: { attempts: number }[] = await m.query(
        `WITH claimed AS (UPDATE community_feedback_contact
            SET queued = false, attempts = attempts + 1, sent_at = statement_timestamp()
            WHERE project = $1 AND id = $2 AND queued AND verified_at IS NULL AND expires_at > statement_timestamp()
            RETURNING attempts) SELECT * FROM claimed`,
        [project, id],
      );
      if (!claimed) return null;
      const bucket = createHmac('sha256', settings.secret)
        .update(email.toLowerCase())
        .digest('hex');
      const quota: unknown[] = await m.query(
        `INSERT INTO community_feedback_quota AS q (bucket, window_start, attempts)
            VALUES ($1, statement_timestamp(), 1) ON CONFLICT (bucket) DO UPDATE SET window_start = EXCLUDED.window_start
            WHERE q.window_start <= EXCLUDED.window_start - interval '20 minutes' RETURNING 1`,
        [`feedback-mail:${bucket}`],
      );
      if (!quota.length) return 'limited' as const;
      await m.query(
        `UPDATE community_feedback_contact SET verify_hash = $3, verify_until = statement_timestamp() + interval '24 hours'
            WHERE project = $1 AND id = $2`,
        [project, id, mailTokenDigest(token)],
      );
      return claimed;
    });
  }

  private stopLink(
    { page, secret }: FeedbackMailSettings,
    project: string,
    id: string,
  ) {
    return link(page, 'stop', feedbackStopToken(secret, project, id));
  }

  private async deliver(
    { smtp }: FeedbackMailSettings,
    to: string,
    copy: { subject: string; text: string },
  ): Promise<Outcome> {
    if (!feedbackMailActive(this.switches)) return 'dropped';
    try {
      await sendEntityMail(smtp, { to, ...copy });
      return 'sent';
    } catch (error) {
      return error instanceof MailRefused ? 'refused' : 'unreachable';
    }
  }
}

/** Deletes contact data past its date, whether or not mail is switched on. */
export async function expireFeedbackContacts(db: Pick<DataSource, 'query'>) {
  const [{ contacts }]: { contacts: number }[] = await db.query(
    `WITH gone AS (DELETE FROM community_feedback_contact WHERE expires_at <= statement_timestamp() RETURNING 1)
     SELECT count(*)::int AS contacts FROM gone`,
  );
  const [{ quotas }]: { quotas: number }[] = await db.query(
    `WITH gone AS (DELETE FROM community_feedback_quota
       WHERE bucket LIKE 'feedback-mail:%' AND window_start < statement_timestamp() - interval '2 hours' RETURNING 1)
     SELECT count(*)::int AS quotas FROM gone`,
  );
  return { contacts, quotas };
}
