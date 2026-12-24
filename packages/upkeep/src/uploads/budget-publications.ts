import { ServiceUnavailableException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';

/** Ties the images of one verified comment to it, and marks the comment reconciled. */
export async function bindBudgetPublication(
  manager: EntityManager,
  publicationId: string,
) {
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

/**
 * Finishes comments whose images were never tied. Replays only already-verified
 * receipts, never a remote POST or a client-supplied id. A receipt that fails is
 * rolled back alone and stays due; the rest of the batch is kept.
 */
export function reconcileBudgetPublications(db: DataSource) {
  return db.transaction(async (manager) => {
    const rows = await manager.query<{ id: string }[]>(
      `SELECT id FROM budget_comment_publication WHERE reconciled_at IS NULL ORDER BY created_at LIMIT 10 FOR UPDATE SKIP LOCKED`,
    );
    const failures: unknown[] = [];
    for (const row of rows)
      await manager
        .transaction((savepoint) => bindBudgetPublication(savepoint, row.id))
        .catch((error: unknown) => failures.push(error));
    return { reconciled: rows.length - failures.length, failures };
  });
}
