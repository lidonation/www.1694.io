import { OPEN_TIES_SQL } from './action-ties.sql';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CLAIM_QUEUE_SQL } from '../entity-claims/entity-claims.service';
import { DETAIL_QUEUE_SQL } from '../entity-details/entity-details.service';
import { KindReviewService } from '../kinds-of-work/kind-review.service';
import { MatchReviewService } from '../treasury-matches/match-review.service';
import type { Reviewer, ReviewQueueCounts } from './entity-review.contract';

/** Each count uses its list's own filter, so the menu and the lists agree. The dispute list filters by network and state in its query. */
@Injectable()
export class ReviewQueuesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly treasuryMatches: MatchReviewService,
    private readonly kindsOfWork: KindReviewService,
  ) {}

  async counts(reviewer: Reviewer): Promise<ReviewQueueCounts> {
    const [[counts], treasury, kinds] = await Promise.all([
      this.db.query<Omit<ReviewQueueCounts, 'total' | 'treasury' | 'kinds'>[]>(
        `SELECT
        (SELECT count(*)::int FROM entity_claims WHERE ${CLAIM_QUEUE_SQL}) AS claims,
        (SELECT count(*)::int FROM entity_disputes WHERE network=$1 AND state='open') AS disputes,
        (SELECT count(DISTINCT entity_id)::int FROM entity_detail_changes WHERE ${DETAIL_QUEUE_SQL}) AS changes,
        (SELECT count(*)::int FROM entity_wallet_link_attempts WHERE network=$1 AND state='review') AS plutus,
        (SELECT count(*)::int FROM entity_tie_requests WHERE network=$1 AND ${OPEN_TIES_SQL}) AS ties`,
        [reviewer.network],
      ),
      this.treasuryMatches.waiting(reviewer),
      this.kindsOfWork.waiting(reviewer),
    ]);
    return {
      ...counts,
      treasury,
      kinds,
      total:
        counts.claims +
        counts.disputes +
        counts.changes +
        counts.plutus +
        counts.ties +
        (treasury ?? 0) +
        (kinds ?? 0),
    };
  }
}
