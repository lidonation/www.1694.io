import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import {
  sendEntityMail,
  smtpSettings,
} from '../entity-messages/entity-mail-transport';
import {
  feedbackIssueEvent,
  type FeedbackInput,
} from './community-feedback.contract';
import {
  feedbackMailVersion,
  feedbackStatusMail,
  feedbackVerificationMail,
} from './feedback-mail-copy';

const digest = (token: string) =>
  createHash('sha256').update(token).digest('hex');
const link = (page: URL, action: 'confirm' | 'stop', token: string) => {
  const url = new URL(page);
  url.hash = new URLSearchParams({ action, token }).toString();
  return url.toString();
};
type Contact = { project: string; id: string; email: string };

@Injectable()
export class FeedbackContactService {
  private readonly logger = new Logger(FeedbackContactService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    @Inject(RuntimeConfigService)
    private readonly runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {}

  private mailActive() {
    return (
      this.runtimeConfig.isEnabled('feedback-intake') &&
      this.runtimeConfig.isEnabled('feedback-mail')
    );
  }

  private settings() {
    const get = (key: string) => this.config.get<string>(key);
    const secret = get('COMMUNITY_FEEDBACK_MAIL_SECRET');
    const webhook = get('COMMUNITY_FEEDBACK_MAIL_WEBHOOK_SECRET');
    const project = get('COMMUNITY_FEEDBACK_GITLAB_PROJECT');
    if (
      !this.mailActive() ||
      get('COMMUNITY_FEEDBACK_MAIL_TEXT_APPROVED') !== feedbackMailVersion ||
      !secret ||
      secret.length < 32 ||
      !webhook ||
      webhook.length < 32 ||
      !project ||
      !/^[\w-]+(?:\.[\w-]+)*(?:\/[\w-]+(?:\.[\w-]+)*)+$/.test(project)
    )
      return null;
    const smtp = smtpSettings(this.config);
    if (!smtp) return null;
    try {
      const page = new URL(get('COMMUNITY_FEEDBACK_MAIL_PAGE_URL'));
      if (
        page.protocol !== 'https:' ||
        page.username ||
        page.password ||
        page.search ||
        page.hash
      )
        return null;
      return { secret, webhook, project, page, smtp };
    } catch {
      return null;
    }
  }

  enabled() {
    return this.settings() !== null;
  }

  private stopToken(secret: string, project: string, id: string) {
    return createHmac('sha256', secret)
      .update(`stop:${project}:${id.toLowerCase()}`)
      .digest('hex');
  }

  async attach(
    m: EntityManager,
    project: string,
    id: string,
    followUp?: FeedbackInput['followUp'],
  ) {
    const settings = this.settings();
    if (!settings || settings.project !== project || !followUp) return;
    await m.query(
      `INSERT INTO community_feedback_contact (project, id, email, resend_hash, stop_hash)
      VALUES ($1, $2, $3, $4, $5) ON CONFLICT (project, id) DO NOTHING`,
      [
        project,
        id,
        followUp.email,
        digest(followUp.resendKey),
        digest(this.stopToken(settings.secret, project, id)),
      ],
    );
  }

  async resend(id: string, key: string) {
    const settings = this.settings();
    if (!settings) return;
    await this.db.query(
      `UPDATE community_feedback_contact SET queued = true
      WHERE project = $1 AND id = $2 AND resend_hash = $3 AND NOT queued
        AND verified_at IS NULL AND expires_at > statement_timestamp() AND attempts < 4
        AND sent_at <= statement_timestamp() - interval '20 minutes'`,
      [settings.project, id, digest(key)],
    );
  }

  async confirm(token: string) {
    const rows: unknown[] = await this.db.query(
      `WITH confirmed AS (
      UPDATE community_feedback_contact SET verified_at = statement_timestamp(), expires_at = statement_timestamp() + interval '90 days',
        verify_hash = NULL, verify_until = NULL, queued = false WHERE verify_hash = $1
        AND expires_at > statement_timestamp() AND verify_until > statement_timestamp() AND verified_at IS NULL
      RETURNING 1) SELECT * FROM confirmed`,
      [digest(token)],
    );
    return { confirmed: rows.length === 1 };
  }

  async stop(token: string) {
    await this.db.query(
      'DELETE FROM community_feedback_contact WHERE stop_hash = $1',
      [digest(token)],
    );
  }

  @Cron('*/30 * * * * *', { waitForCompletion: true })
  async sendQueuedMail() {
    try {
      await this.db.query(
        'DELETE FROM community_feedback_contact WHERE expires_at <= statement_timestamp()',
      );
      await this.db.query(
        "DELETE FROM community_feedback_quota WHERE bucket LIKE 'feedback-mail:%' AND window_start < statement_timestamp() - interval '2 hours'",
      );
      const settings = this.settings();
      if (!settings) return;
      await this.sendStatusUpdates(settings);
      if (!this.mailActive()) return;
      const candidates: Contact[] = await this.db.query(
        `SELECT c.project, c.id, c.email FROM community_feedback_contact c
        JOIN community_feedback_receipt r USING (project, id)
        WHERE c.project = $1 AND c.queued AND c.verified_at IS NULL AND c.expires_at > statement_timestamp()
          AND r.state = 'confirmed' ORDER BY c.expires_at LIMIT 10`,
        [settings.project],
      );
      await Promise.all(
        candidates.map(async ({ project, id, email }) => {
          const token = randomBytes(32).toString('hex');
          const claimed = await this.db.transaction(async (m) => {
            if (!this.mailActive()) return false;
            const rows: unknown[] = await m.query(
              `WITH claimed AS (UPDATE community_feedback_contact
            SET queued = false, attempts = attempts + 1, sent_at = statement_timestamp()
            WHERE project = $1 AND id = $2 AND queued AND verified_at IS NULL AND expires_at > statement_timestamp()
            RETURNING 1) SELECT * FROM claimed`,
              [project, id],
            );
            if (!rows.length) return false;
            const bucket = createHmac('sha256', settings.secret)
              .update(email.toLowerCase())
              .digest('hex');
            const quota: unknown[] = await m.query(
              `INSERT INTO community_feedback_quota AS q (bucket, window_start, attempts)
            VALUES ($1, statement_timestamp(), 1) ON CONFLICT (bucket) DO UPDATE SET window_start = EXCLUDED.window_start
            WHERE q.window_start <= EXCLUDED.window_start - interval '20 minutes' RETURNING 1`,
              [`feedback-mail:${bucket}`],
            );
            if (!quota.length) return false;
            await m.query(
              `UPDATE community_feedback_contact SET verify_hash = $3, verify_until = statement_timestamp() + interval '24 hours'
            WHERE project = $1 AND id = $2`,
              [project, id, digest(token)],
            );
            return true;
          });
          if (claimed)
            await this.deliver(
              settings.smtp,
              email,
              feedbackVerificationMail(
                link(settings.page, 'confirm', token),
                link(
                  settings.page,
                  'stop',
                  this.stopToken(settings.secret, project, id),
                ),
              ),
            );
        }),
      );
    } catch {
      this.logger.warn('Feedback contact maintenance failed');
    }
  }

  async event(secret: string | undefined, payload: unknown) {
    const webhook = this.config.get<string>(
      'COMMUNITY_FEEDBACK_MAIL_WEBHOOK_SECRET',
    );
    if (
      !webhook ||
      webhook.length < 32 ||
      !secret ||
      !timingSafeEqual(
        Buffer.from(digest(secret)),
        Buffer.from(digest(webhook)),
      )
    )
      throw new NotFoundException();
    // Paused or a CMS outage: acknowledge without recording, so GitLab does
    // not mark the hook as failing and auto-disable it.
    const settings = this.settings();
    if (!settings) return;
    const event = feedbackIssueEvent.safeParse(payload);
    if (
      !event.success ||
      event.data.project.path_with_namespace !== settings.project
    )
      return;
    const { iid, action, updated_at, confidential } =
      event.data.object_attributes;
    const occurred = new Date(updated_at);
    if (
      !Number.isFinite(occurred.valueOf()) ||
      occurred.valueOf() > Date.now() + 60_000
    )
      return;
    try {
      await this.db.query(
        `UPDATE community_feedback_receipt SET is_public = $3 WHERE project = $1 AND iid = $2`,
        [settings.project, iid, !confidential],
      );
      await this.db.query(
        `INSERT INTO community_feedback_delivery (project, id, occurred_at, action)
        SELECT c.project, c.id, $3, $4 FROM community_feedback_contact c JOIN community_feedback_receipt r USING (project, id)
        WHERE r.project = $1 AND r.iid = $2 AND c.verified_at <= $3 AND c.expires_at > statement_timestamp()
        ON CONFLICT DO NOTHING`,
        [settings.project, iid, occurred, action],
      );
    } catch {
      throw new ServiceUnavailableException(
        'Feedback updates temporarily unavailable',
      );
    }
  }

  private async sendStatusUpdates(
    settings: NonNullable<ReturnType<FeedbackContactService['settings']>>,
  ) {
    if (!this.mailActive()) return;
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
    await Promise.all(
      claimed.map(({ id, action }) =>
        this.db.transaction(async (m) => {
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
          if (!recipient) return;
          const url = recipient.is_public
            ? `https://gitlab.2lovelaces.io/${settings.project}/-/work_items/${recipient.iid}`
            : null;
          await this.deliver(
            settings.smtp,
            recipient.email,
            feedbackStatusMail(
              action,
              recipient.iid,
              url,
              link(
                settings.page,
                'stop',
                this.stopToken(settings.secret, settings.project, id),
              ),
            ),
          );
        }),
      ),
    );
  }

  private async deliver(
    smtp: NonNullable<ReturnType<typeof smtpSettings>>,
    to: string,
    copy: { subject: string; text: string },
  ) {
    if (!this.mailActive()) return;
    try {
      await sendEntityMail(smtp, { to, ...copy });
    } catch {
      this.logger.warn('Feedback email delivery failed');
    }
  }
}
