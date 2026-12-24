import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { timingSafeEqual } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import {
  feedbackMailSettings,
  feedbackStopToken,
  MAX_CONFIRMATIONS,
  mailTokenDigest as digest,
} from '../mail/shared/feedback-mail';
import {
  feedbackIssueEvent,
  type FeedbackInput,
} from './community-feedback.contract';

@Injectable()
export class FeedbackContactService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    @Inject(RuntimeConfigService)
    private readonly runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {}

  private settings() {
    const settings = feedbackMailSettings(this.config, this.runtimeConfig);
    return typeof settings === 'string' ? null : settings;
  }

  enabled() {
    return this.settings() !== null;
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
        digest(feedbackStopToken(settings.secret, project, id)),
      ],
    );
  }

  async resend(id: string, key: string) {
    const settings = this.settings();
    if (!settings) return;
    await this.db.query(
      `UPDATE community_feedback_contact SET queued = true
      WHERE project = $1 AND id = $2 AND resend_hash = $3 AND NOT queued
        AND verified_at IS NULL AND expires_at > statement_timestamp() AND attempts < ${MAX_CONFIRMATIONS}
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
}
