import { RuntimeConfigService } from '../runtime-config/runtime-config.service';
import {
  Inject,
  ConflictException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHmac } from 'node:crypto';
import { DataSource, type EntityManager } from 'typeorm';
import type { Request } from 'express';
import {
  disputeClient,
  disputeClientBucket,
} from '../entity-disputes/dispute-client';
import type {
  FeedbackCounts,
  FeedbackSubmission,
  FeedbackKind,
  FeedbackMetrics,
  FeedbackReceipt,
} from './community-feedback.contract';
import { FeedbackGitLab } from './feedback-gitlab';
import { FeedbackContactService } from './feedback-contact.service';
import { FeedbackGuard } from './feedback-guard';

const unavailable = () =>
  new ServiceUnavailableException('Feedback temporarily unavailable');
const limited = () => new HttpException('Please wait before retrying', 429);
const freshFor = 60_000;
type Snapshot = Extract<FeedbackMetrics, { counts: FeedbackCounts }>;
type ReceiptRow = {
  fingerprint: string;
  state: 'checking' | 'retryable' | 'confirmed';
  iid: number | null;
  is_public: boolean;
};

@Injectable()
export class CommunityFeedbackService {
  private snapshot?: Snapshot;
  private metricsFlight?: Promise<FeedbackMetrics>;
  private refreshAfter = 0;

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly contacts: FeedbackContactService,
    private readonly guard: FeedbackGuard,
    @Inject(RuntimeConfigService)
    private readonly runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {}

  private gitlab() {
    const project = this.config.get<string>(
      'COMMUNITY_FEEDBACK_GITLAB_PROJECT',
    );
    const token = this.config.get<string>('COMMUNITY_FEEDBACK_GITLAB_TOKEN');
    const authorId = Number(
      this.config.get('COMMUNITY_FEEDBACK_GITLAB_AUTHOR_ID'),
    );
    if (
      this.config.get('COMMUNITY_FEEDBACK_ENABLED') !== 'true' ||
      !project ||
      !token ||
      !Number.isSafeInteger(authorId) ||
      authorId <= 0 ||
      !this.config.get('JWT_SECRET') ||
      !/^[\w-]+(?:\.[\w-]+)*(?:\/[\w-]+(?:\.[\w-]+)*)+$/.test(project)
    )
      return null;
    return new FeedbackGitLab(project, token, authorId);
  }

  private hmac(value: string) {
    return createHmac('sha256', this.config.getOrThrow<string>('JWT_SECRET'))
      .update(value)
      .digest('hex');
  }

  private async quota(
    m: EntityManager,
    bucket: string,
    window: number,
    limit: number,
  ) {
    const rows: unknown[] = await m.query(
      `
      INSERT INTO community_feedback_quota AS quota (bucket, window_start, attempts)
      VALUES ($1, statement_timestamp(), 1)
      ON CONFLICT (bucket) DO UPDATE
        SET window_start = CASE WHEN quota.window_start <= EXCLUDED.window_start - $2 * interval '1 second'
                                THEN EXCLUDED.window_start ELSE quota.window_start END,
            attempts = CASE WHEN quota.window_start <= EXCLUDED.window_start - $2 * interval '1 second'
                            THEN 1 ELSE quota.attempts + 1 END
        WHERE quota.attempts < $3 OR quota.window_start <= EXCLUDED.window_start - $2 * interval '1 second'
      RETURNING 1`,
      [bucket, window, limit],
    );
    if (!rows.length) throw limited();
  }

  private async limitClient(req: Request, lane: 'submit' | 'lookup') {
    const client = disputeClient(
      req,
      this.config.get<string>('ENTITY_DISPUTE_TRUSTED_PROXIES'),
    );
    const key = this.hmac(
      `community-feedback:${lane}:${disputeClientBucket(client)}`,
    );
    await this.quota(this.db.manager, key, 60, lane === 'submit' ? 5 : 20);
  }

  private async read(
    gitlab: FeedbackGitLab,
    id: string,
  ): Promise<FeedbackReceipt> {
    const [row]: ReceiptRow[] = await this.db.query(
      `SELECT state, iid, is_public FROM community_feedback_receipt WHERE project = $1 AND id = $2`,
      [gitlab.project, id],
    );
    if (!row) return { state: 'missing' };
    if (row.state === 'confirmed' && row.iid !== null)
      return {
        state: 'confirmed',
        iid: row.iid,
        ...(row.is_public && { url: gitlab.publicUrl(row.iid) }),
      };
    return { state: row.state === 'retryable' ? 'retryable' : 'checking' };
  }

  private async confirm(
    gitlab: FeedbackGitLab,
    id: string,
    { iid, isPublic }: { iid: number; isPublic: boolean },
  ) {
    await this.db.query(
      `UPDATE community_feedback_receipt SET state = 'confirmed', iid = $3, is_public = $4 WHERE project = $1 AND id = $2 AND state = 'checking'`,
      [gitlab.project, id, iid, isPublic],
    );
  }

  private async reconcile(
    gitlab: FeedbackGitLab,
    id: string,
  ): Promise<FeedbackReceipt> {
    const claimed: unknown[] = await this.db.query(
      `
      WITH claimed AS (
        UPDATE community_feedback_receipt SET last_checked_at = statement_timestamp()
        WHERE project = $1 AND id = $2 AND state = 'checking'
          AND last_checked_at <= statement_timestamp() - interval '8 seconds'
        RETURNING 1
      ) SELECT * FROM claimed`,
      [gitlab.project, id],
    );
    if (claimed.length) {
      const found = await gitlab.find(id).catch((): null => null);
      if (found) await this.confirm(gitlab, id, found);
    }
    return this.read(gitlab, id);
  }

  async lookup(id: string, req: Request): Promise<FeedbackReceipt> {
    const gitlab = this.gitlab();
    if (!gitlab) throw unavailable();
    try {
      await this.limitClient(req, 'lookup');
      return await this.reconcile(gitlab, id);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw unavailable();
    }
  }

  private open() {
    const gitlab = this.gitlab();
    if (
      !gitlab ||
      !this.guard.configured() ||
      !this.runtimeConfig.isEnabled('feedback-intake')
    )
      throw unavailable();
    return gitlab;
  }

  form() {
    this.open();
    return this.guard.form();
  }

  async submit(
    input: FeedbackSubmission,
    req: Request,
  ): Promise<FeedbackReceipt> {
    const gitlab = this.open();
    const id = input.receiptId;
    try {
      await this.limitClient(req, 'submit');
      await this.guard.check(input);
      const fingerprint = this.hmac(
        JSON.stringify([
          gitlab.project,
          id,
          input.kind,
          input.title,
          input.details,
          input.more,
          input.page,
        ]),
      );
      const reserved = await this.db.transaction(async (m) => {
        if (!this.runtimeConfig.isEnabled('feedback-intake'))
          throw unavailable();
        const rows: unknown[] = await m.query(
          `
          INSERT INTO community_feedback_receipt AS receipt (project, id, kind, fingerprint, state)
          VALUES ($1, $2, $3, $4, 'checking')
          ON CONFLICT (project, id) DO UPDATE SET state = 'checking', last_checked_at = statement_timestamp()
          WHERE receipt.state = 'retryable' AND receipt.fingerprint = EXCLUDED.fingerprint
          RETURNING 1`,
          [gitlab.project, id, input.kind, fingerprint],
        );
        if (rows.length) {
          await this.quota(m, `writes:${gitlab.project}`, 3600, 30);
          await this.contacts.attach(m, gitlab.project, id, input.followUp);
          return true;
        }
        const [row]: ReceiptRow[] = await m.query(
          `SELECT fingerprint FROM community_feedback_receipt WHERE project = $1 AND id = $2`,
          [gitlab.project, id],
        );
        if (row?.fingerprint !== fingerprint)
          throw new ConflictException('Receipt belongs to another submission');
        return false;
      });
      if (!reserved) return await this.reconcile(gitlab, id);
      const { kind, title, details, more, page } = input;
      const paused = !this.runtimeConfig.isEnabled('feedback-intake');
      const created = paused
        ? 'rejected'
        : await gitlab
            .create({ receiptId: id, kind, title, details, more, page })
            .catch((): null => null);
      if (created === 'rejected') {
        await this.db.query(
          `WITH rejected AS (
            UPDATE community_feedback_receipt SET state = 'retryable'
            WHERE project = $1 AND id = $2 AND state = 'checking'
            RETURNING project, id
          )
          DELETE FROM community_feedback_contact c USING rejected r
          WHERE c.project = r.project AND c.id = r.id`,
          [gitlab.project, id],
        );
        if (paused) throw unavailable();
      } else if (created) {
        await this.confirm(gitlab, id, created);
      }
      return await this.read(gitlab, id);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      // Do not log request content, keys, upstream response bodies, or SQL parameters.
      throw unavailable();
    }
  }

  async metrics(): Promise<FeedbackMetrics> {
    const gitlab = this.gitlab();
    if (!gitlab) return { state: 'disabled' };
    if (this.metricsFlight !== undefined) return this.metricsFlight;
    if (this.refreshAfter > Date.now())
      return this.snapshot ?? { state: 'unavailable' };
    this.metricsFlight = this.refresh(gitlab).finally(() => {
      this.metricsFlight = undefined;
    });
    return this.metricsFlight;
  }

  private async refresh(gitlab: FeedbackGitLab): Promise<FeedbackMetrics> {
    try {
      await this.db.query(
        `DELETE FROM community_feedback_quota WHERE window_start < statement_timestamp() - interval '2 hours'`,
      );
      // A visitor may leave before polling. Revisit the least recently checked
      // receipts in bounded batches so accepted issues can still enter the totals.
      const pending: { id: string }[] = await this.db.query(
        `SELECT id FROM community_feedback_receipt WHERE project = $1 AND state = 'checking'
         AND last_checked_at <= statement_timestamp() - interval '1 minute'
         ORDER BY last_checked_at LIMIT 8`,
        [gitlab.project],
      );
      await Promise.all(pending.map(({ id }) => this.reconcile(gitlab, id)));
      const rows: { iid: number; kind: FeedbackKind }[] = await this.db.query(
        `SELECT iid, kind FROM community_feedback_receipt WHERE project = $1 AND state = 'confirmed' ORDER BY iid`,
        [gitlab.project],
      );
      const counts: FeedbackCounts = {
        total: rows.length,
        open: 0,
        closed: 0,
        bug: 0,
        feature: 0,
      };
      let missing = false;
      const signal = AbortSignal.timeout(8000);
      for (let offset = 0; offset < rows.length; offset += 100) {
        const batch = rows.slice(offset, offset + 100);
        const states = await gitlab.states(
          batch.map(({ iid }) => iid),
          signal,
        );
        await this.db.query(
          `UPDATE community_feedback_receipt SET is_public = NOT is_public
           WHERE project = $1 AND iid = ANY($2::int[]) AND is_public <> (iid = ANY($3::int[]))`,
          [
            gitlab.project,
            [...states.keys()],
            [...states].flatMap(([iid, { isPublic }]) => (isPublic ? iid : [])),
          ],
        );
        for (const { iid, kind } of batch) {
          const issue = states.get(iid);
          if (!issue) {
            missing = true;
            continue;
          }
          counts[kind]++;
          counts[issue.state === 'opened' ? 'open' : 'closed']++;
        }
      }
      // Visibility is saved for the rest, but a partial total is never shown.
      if (missing) throw new Error('Incomplete issue states');
      this.snapshot = {
        state: 'available',
        counts,
        observedAt: new Date().toISOString(),
      };
      this.refreshAfter = Date.now() + freshFor;
      return this.snapshot;
    } catch {
      if (this.snapshot) this.snapshot = { ...this.snapshot, state: 'stale' };
      this.refreshAfter = Date.now() + 10_000;
      return this.snapshot ?? { state: 'unavailable' };
    }
  }
}
