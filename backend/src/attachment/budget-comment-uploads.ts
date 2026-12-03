import { budgetId } from '../actions-proposals/budget-interaction.schemas';
import { createHash } from 'node:crypto';
import {
  BadGatewayException,
  Inject,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource, type EntityManager } from 'typeorm';
import {
  readBudgetRecord,
  type BudgetRecord,
} from '../actions-proposals/budget-upstream';
import { referencedUploadIds } from './upload-bindings';
import { uploadPath, type UploadReceipt } from './upload-contract';
import {
  BUDGET_UPLOAD_RELEASE,
  type VerifiedBudgetComment,
} from './budget-upload.contract';

const hash = (content: string) =>
  createHash('sha256').update(content).digest('hex');
const identifier = (value: unknown) => {
  const parsed = budgetId.safeParse(value);
  return parsed.success ? parsed.data : null;
};
const rootParent = (value: unknown) => value === undefined || value === null;
const parent = (value: unknown) =>
  rootParent(value) ? null : identifier(value);

/** Only a server-authenticated publication response can establish provenance. */
export function verifyBudgetComment(
  value: unknown,
  expected: Omit<VerifiedBudgetComment, 'externalId'>,
): VerifiedBudgetComment {
  const row = readBudgetRecord(value);
  const attrs = row.attributes;
  if (
    !expected.source ||
    identifier(attrs.bd_proposal_id) !== expected.proposalId ||
    parent(attrs.comment_parent_id) !== expected.parentId ||
    (!rootParent(attrs.comment_parent_id) &&
      !identifier(attrs.comment_parent_id)) ||
    attrs.comment_text !== expected.content
  )
    throw new BadGatewayException(
      'The proposal service returned a different comment.',
    );
  return { ...expected, externalId: row.id };
}

@Injectable()
export class BudgetCommentUploads {
  private readonly logger = new Logger(BudgetCommentUploads.name);
  constructor(
    private readonly db: DataSource,
    @Optional()
    @Inject(BUDGET_UPLOAD_RELEASE)
    private readonly released = false,
  ) {}

  assertReleased() {
    if (!this.released)
      throw new ServiceUnavailableException(
        'Budget image uploads await live storage acceptance.',
      );
  }

  /** Durable ambiguity fence independent of poll-registry replacement. Identical retries never POST twice. */
  async claim(
    comment: Omit<VerifiedBudgetComment, 'externalId'>,
    stakeKey: string,
  ): Promise<string | null> {
    const values = [
      comment.source,
      comment.proposalId,
      comment.parentId ?? 'root',
      stakeKey,
      hash(comment.content),
    ];
    const inserted = await this.db.query<{ source: string }[]>(
      `INSERT INTO budget_comment_attempt(source,proposal_id,parent_key,stake_key,content_hash)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING source`,
      values,
    );
    if (inserted.length) return null;
    const [verified] = await this.db.query<{ external_id: string }[]>(
      `SELECT external_id FROM budget_comment_publication
      WHERE source=$1 AND proposal_id=$2 AND coalesce(parent_id,'root')=$3 AND stake_key=$4 AND content_hash=$5 ORDER BY created_at LIMIT 1`,
      values,
    );
    if (!verified)
      throw new ServiceUnavailableException(
        'The earlier comment publication is uncertain. Do not publish again; reconciliation is required.',
      );
    return verified.external_id;
  }

  /** Only a definitive upstream refusal proves no write was applied. */
  async refused(
    comment: Omit<VerifiedBudgetComment, 'externalId'>,
    stakeKey: string,
  ) {
    await this.db.query(
      `DELETE FROM budget_comment_attempt WHERE source=$1 AND proposal_id=$2 AND parent_key=$3 AND stake_key=$4 AND content_hash=$5`,
      [
        comment.source,
        comment.proposalId,
        comment.parentId ?? 'root',
        stakeKey,
        hash(comment.content),
      ],
    );
  }

  /** Independent commit: survives a later binding/registry transaction failure. No tokens or source copy. */
  async remember(
    comment: VerifiedBudgetComment,
    stakeKey: string,
    apiOrigin: string,
  ): Promise<string> {
    const ids = referencedUploadIds(comment.content, apiOrigin);
    await this.db.query(
      `INSERT INTO budget_comment_publication(source,proposal_id,external_id,parent_id,stake_key,content_hash,upload_ids)
      VALUES($1,$2,$3,$4,$5,$6,$7::uuid[]) ON CONFLICT(source,external_id) DO NOTHING`,
      [
        comment.source,
        comment.proposalId,
        comment.externalId,
        comment.parentId,
        stakeKey,
        hash(comment.content),
        ids,
      ],
    );
    const [row] = await this.db.query<{ id: string; same: boolean }[]>(
      `SELECT id,
      (proposal_id=$3 AND parent_id IS NOT DISTINCT FROM $4::text AND stake_key=$5 AND content_hash=$6) AS same
      FROM budget_comment_publication WHERE source=$1 AND external_id=$2`,
      [
        comment.source,
        comment.externalId,
        comment.proposalId,
        comment.parentId,
        stakeKey,
        hash(comment.content),
      ],
    );
    if (!row?.same)
      throw new BadGatewayException(
        'The publication receipt conflicts with existing provenance.',
      );
    return row.id;
  }

  async bind(manager: EntityManager, publicationId: string) {
    const [p] = await manager.query<{ id: string }[]>(
      `SELECT id FROM budget_comment_publication WHERE id=$1 FOR UPDATE`,
      [publicationId],
    );
    if (!p)
      throw new ServiceUnavailableException(
        'The publication receipt is unavailable.',
      );
    await manager.query(
      `UPDATE attachment a SET "budgetPublicationId"=p.id,"boundAt"=clock_timestamp()
      FROM budget_comment_publication p WHERE p.id=$1 AND a."publicId"=ANY(p.upload_ids)
      AND a.kind='budget-comment' AND a."budgetSource"=p.source AND a."intendedProposalId"=p.proposal_id
      AND a.uploader=p.stake_key AND a."boundAt" IS NULL AND a."deletedAt" IS NULL AND NOT a.legacy
      AND a."createdAt">clock_timestamp()-interval '24 hours'`,
      [publicationId],
    );
    await manager.query(
      'UPDATE budget_comment_publication SET reconciled_at=clock_timestamp() WHERE id=$1',
      [publicationId],
    );
  }

  /** Every read joins exact source/proposal/comment/parent/source hash, never merely an external number. */
  async decorate(
    source: string,
    proposalId: string,
    rows: BudgetRecord[],
    manager: EntityManager | DataSource = this.db,
  ) {
    type Bound = Omit<UploadReceipt, 'url'> & {
      externalId: string;
      contentHash: string;
      parentId: string | null;
    };
    const bound = rows.length
      ? await manager.query<Bound[]>(
          `SELECT a.id,a."publicId",a."originalName" AS name,a."mediaType",a."sizeBytes",
      p.external_id AS "externalId",p.content_hash AS "contentHash",p.parent_id AS "parentId"
      FROM attachment a JOIN budget_comment_publication p ON a."budgetPublicationId"=p.id
      WHERE p.source=$1 AND p.proposal_id=$2 AND p.external_id=ANY($3::text[]) AND a.kind='budget-comment'
      AND a."boundAt" IS NOT NULL AND a."deletedAt" IS NULL ORDER BY a.id`,
          [source, proposalId, rows.map((row) => row.id)],
        )
      : [];
    const byId = new Map<string, Bound[]>();
    for (const upload of bound) {
      const list = byId.get(upload.externalId) ?? [];
      list.push(upload);
      byId.set(upload.externalId, list);
    }
    return rows.map((row) => {
      const attrs = row.attributes;
      const valid =
        identifier(attrs.bd_proposal_id) === proposalId &&
        typeof attrs.comment_text === 'string' &&
        (rootParent(attrs.comment_parent_id) ||
          identifier(attrs.comment_parent_id) !== null);
      const contentHash = valid ? hash(attrs.comment_text as string) : null;
      const uploads: UploadReceipt[] = valid
        ? (byId.get(row.id) ?? [])
            .filter(
              (upload) =>
                upload.contentHash === contentHash &&
                upload.parentId === parent(attrs.comment_parent_id),
            )
            .map(
              ({
                externalId: _externalId,
                contentHash: _contentHash,
                parentId: _parentId,
                ...upload
              }) => ({ ...upload, url: uploadPath(upload.publicId) }),
            )
        : [];
      return {
        ...row,
        attributes: {
          ...attrs,
          tiedUploadIds: uploads.map((upload) => upload.id),
          uploads,
        },
      };
    });
  }

  /** Replays only already-verified receipts, never a remote POST or a client-supplied id. */
  @Interval(60_000)
  async recover() {
    try {
      await this.db.transaction(async (manager) => {
        const rows = await manager.query<{ id: string }[]>(
          `SELECT id FROM budget_comment_publication WHERE reconciled_at IS NULL ORDER BY created_at LIMIT 10 FOR UPDATE SKIP LOCKED`,
        );
        for (const row of rows) await this.bind(manager, row.id);
      });
    } catch {
      this.logger.warn('Budget upload receipt reconciliation will be retried.');
    }
  }
}
