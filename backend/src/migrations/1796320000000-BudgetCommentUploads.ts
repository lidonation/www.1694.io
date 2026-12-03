import type { MigrationInterface, QueryRunner } from 'typeorm';

export class BudgetCommentUploads1796320000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE attachment DROP CONSTRAINT attachment_kind_check;
      ALTER TABLE attachment ADD CONSTRAINT attachment_kind_check CHECK (kind IN ('note','response','proposal','budget-comment'));
      CREATE TABLE budget_comment_attempt (
        source text NOT NULL, proposal_id text NOT NULL, parent_key text NOT NULL, stake_key text NOT NULL,
        content_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        PRIMARY KEY(source,proposal_id,parent_key,stake_key,content_hash));
      CREATE TABLE budget_comment_publication (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), source text NOT NULL, proposal_id text NOT NULL,
        external_id text NOT NULL, parent_id text, stake_key text NOT NULL, content_hash text NOT NULL,
        upload_ids uuid[] NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        reconciled_at timestamptz, UNIQUE(source,external_id));
      CREATE INDEX budget_comment_pending_receipts ON budget_comment_publication(created_at) WHERE reconciled_at IS NULL;
      CREATE INDEX budget_comment_request_receipt ON budget_comment_publication(source,proposal_id,stake_key,content_hash,coalesce(parent_id,'root'));
      ALTER TABLE attachment ADD COLUMN "budgetSource" text, ADD COLUMN "intendedProposalId" text,
        ADD COLUMN "budgetPublicationId" uuid REFERENCES budget_comment_publication(id);
      ALTER TABLE attachment ADD CONSTRAINT attachment_budget_target CHECK (
        kind <> 'budget-comment' OR ("budgetSource" IS NOT NULL AND "intendedProposalId" IS NOT NULL
          AND "noteId" IS NULL AND "commentId" IS NULL AND "intendedNoteId" IS NULL AND NOT legacy
          AND (("boundAt" IS NULL AND "budgetPublicationId" IS NULL) OR ("boundAt" IS NOT NULL AND "budgetPublicationId" IS NOT NULL))));
      CREATE INDEX attachment_budget_publication ON attachment("budgetPublicationId") WHERE "budgetPublicationId" IS NOT NULL;`);
  }
  async down(runner: QueryRunner): Promise<void> {
    const [row] = (await runner.query(
      `SELECT count(*)::text FROM attachment WHERE kind='budget-comment'`,
    )) as { count: string }[];
    if (Number(row.count))
      throw new Error(
        'Remove budget uploads through the guarded lifecycle before rollback.',
      );
    const [ambiguous] =
      (await runner.query(`SELECT count(*)::text FROM budget_comment_attempt a WHERE NOT EXISTS (
      SELECT 1 FROM budget_comment_publication p WHERE p.source=a.source AND p.proposal_id=a.proposal_id
      AND coalesce(p.parent_id,'root')=a.parent_key AND p.stake_key=a.stake_key AND p.content_hash=a.content_hash)`)) as {
        count: string;
      }[];
    if (Number(ambiguous.count))
      throw new Error(
        'Reconcile ambiguous budget comment attempts before rollback.',
      );
    const [pending] = (await runner.query(
      `SELECT count(*)::text FROM budget_comment_publication WHERE reconciled_at IS NULL`,
    )) as { count: string }[];
    if (Number(pending.count))
      throw new Error(
        'Reconcile verified budget publication receipts before rollback.',
      );
    await runner.query(`ALTER TABLE attachment DROP CONSTRAINT attachment_budget_target,
      DROP COLUMN "budgetSource", DROP COLUMN "intendedProposalId", DROP COLUMN "budgetPublicationId";
      DROP TABLE budget_comment_publication; DROP TABLE budget_comment_attempt;
      ALTER TABLE attachment DROP CONSTRAINT attachment_kind_check;
      ALTER TABLE attachment ADD CONSTRAINT attachment_kind_check CHECK (kind IN ('note','response','proposal'));`);
  }
}
