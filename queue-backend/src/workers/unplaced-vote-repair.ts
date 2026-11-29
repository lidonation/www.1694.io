import { Logger } from '@nestjs/common';
import { DataSource, QueryFailedError } from 'typeorm';
import { ProviderDeferred } from '../blockfrost/request-budget';
import { batchDatabase, syncItem, targets } from '../blockfrost/sync-run';
import {
  persistChainVote,
  VoteChainReader,
  ChainVoteIdentity,
} from './vote-chain';

interface ResidualVote {
  id: string;
  proposal_id: string;
  tx_hash: string;
  cert_index: number;
  voter: string;
  vote: ChainVoteIdentity['vote'];
  proposal_tx_hash: string | null;
  proposal_index: number | null;
}

const logger = new Logger('UnplacedVoteRepair');

/**
 * Repair stored votes even when a provider's current DRep pages omit them.
 * Returns how many stored votes are still unplaced. They stay null and are
 * retried by the next run; one unresolvable vote must not stall ingestion.
 */
export async function repairUnplacedVotes(
  db: DataSource,
  reader: VoteChainReader,
): Promise<number> {
  let after = '0';
  let unresolved = 0;
  for (;;) {
    const rows = await targets(`unplaced-votes:${after}`, () =>
      batchDatabase(db).query<ResidualVote[]>(
        `SELECT v.id,v.proposal_id,v.tx_hash,v.cert_index,v.voter,v.vote,
         p.tx_hash AS proposal_tx_hash,p.cert_index AS proposal_index
       FROM proposal_votes v LEFT JOIN proposals p ON p.id=v.proposal_id
       WHERE v.id>$1 AND LOWER(v.voter_role)='drep'
         AND (v.block_time IS NULL OR v.vote_epoch IS NULL OR v.block_slot IS NULL)
       ORDER BY v.id LIMIT 100`,
        [after],
      ),
    );
    if (!rows.length) return unresolved;
    for (const row of rows) {
      const placed = await syncItem(`unplaced-vote:${row.id}`, async () => {
        // No proposal provenance: never invent it; retry on a later run.
        if (row.proposal_tx_hash === null || row.proposal_index === null)
          return false;
        try {
          await persistChainVote(batchDatabase(db), reader, row.proposal_id, {
            txHash: row.tx_hash,
            certIndex: row.cert_index,
            voter: row.voter,
            vote: row.vote,
            proposalTxHash: row.proposal_tx_hash,
            proposalIndex: row.proposal_index,
          });
        } catch (error) {
          // Budget deferral and database failures keep the run's own semantics.
          if (
            error instanceof ProviderDeferred ||
            error instanceof QueryFailedError
          )
            throw error;
          logger.warn(
            `Residual vote unresolved vote=${row.id} error=${error instanceof Error ? error.name : 'unknown'}`,
          );
          return false;
        }
        const pending = await batchDatabase(db).query<{ id: string }[]>(
          `SELECT id FROM proposal_votes WHERE id=$1
            AND (block_time IS NULL OR vote_epoch IS NULL OR block_slot IS NULL)`,
          [row.id],
        );
        return pending.length === 0;
      });
      if (!placed) unresolved++;
      after = row.id;
    }
  }
}
