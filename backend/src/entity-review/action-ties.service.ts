import {
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { consumeEntityClaimRate } from '../entity-claims/entity-claim-rate';
import { EntityMessages } from '../entity-messages/entity-messages';
import { entityNetworkSchema } from '../entity-registry/entity-registry.schema';
import { actionSummary } from '../entity-wallet-links/entity-wallet-links.public';
import {
  canonicalActionId,
  resolveActionId,
} from '../proposals/proposal-votes.service';
import type {
  DecideTieRequest,
  PendingActionTie,
  ReviewActionTie,
  SubmitTieRequest,
} from './action-ties.contract';
import {
  ACTION_SQL,
  OPEN_TIES_SQL,
  PENDING_TIES_SQL,
  REVIEW_TIES_SQL,
} from './action-ties.sql';
import type { Reviewer } from './entity-review.contract';
import { EntityReviewWriter } from './entity-review.writer';
import { reviewEntity, type StoredReviewEntity } from './review-entity';

type PendingRow = {
  id: string;
  ref: string;
  title: string | null;
  submittedAt: Date;
};
type QueueRow = PendingRow &
  ReviewActionTie['chain'] & {
    entity: StoredReviewEntity;
    kind: string | null;
    actionSubmittedAt: Date | null;
    authors: string[];
    tiedEntities: ReviewActionTie['action']['tiedEntities'];
    statement: string;
    evidenceUrl: string | null;
  };

/** The indexed action and the title a Record or message names: its trimmed title, else its CIP-129 ID. */
async function readAction(m: Pick<EntityManager, 'query'>, ref: string) {
  const [action] = await m.query<{ title: string | null; indexed: boolean }[]>(
    ACTION_SQL,
    [ref],
  );
  return {
    ...action,
    recordTitle: action.title?.trim() || canonicalActionId(ref),
  };
}

function pending(row: PendingRow): PendingActionTie {
  return {
    id: row.id,
    submittedAt: row.submittedAt.toISOString(),
    action: actionSummary(row),
  };
}

@Injectable()
export class ActionTiesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly writer: EntityReviewWriter,
  ) {}

  private network() {
    const parsed = entityNetworkSchema.safeParse(
      this.config.get('CARDANO_NETWORK'),
    );
    if (!parsed.success) throw new ServiceUnavailableException();
    return parsed.data;
  }

  private async managed(
    m: Pick<EntityManager, 'query'>,
    slug: string,
    stakeKey: string,
    lock = false,
  ) {
    const [entity] = await m.query<{ id: string }[]>(
      `SELECT e.id FROM entity_slugs s JOIN entities e ON e.id=s.entity_id
      WHERE s.slug=$1${lock ? ' FOR UPDATE OF e' : ''}`,
      [slug],
    );
    if (!entity) throw new NotFoundException();
    // Same entity-before-claim lock order as manager removal.
    const [claim] = await m.query<{ id: string }[]>(
      `SELECT id FROM entity_claims
      WHERE entity_id=$1 AND stake_key=$2 AND state='approved'`,
      [entity.id, stakeKey],
    );
    if (!claim) throw new NotFoundException();
    return { entityId: entity.id, claimId: claim.id };
  }

  async submit(slug: string, stakeKey: string, input: SubmitTieRequest) {
    await this.managed(this.db, slug, stakeKey);
    const network = this.network();
    await consumeEntityClaimRate(this.db, stakeKey, 'tie_request');
    const ref = resolveActionId(input.actionId);
    return this.db.transaction(async (m) => {
      const { entityId, claimId } = await this.managed(m, slug, stakeKey, true);
      const action = await readAction(m, ref);
      if (!action.indexed)
        throw new NotFoundException(
          'Governance action not found on this network',
        );
      const [row] = await m.query<{ id: string; submittedAt: Date }[]>(
        `INSERT INTO entity_tie_requests(entity_id,claim_id,network,action_ref,statement,evidence_url)
        SELECT $1,$2,$3,$4,$5,$6 WHERE NOT EXISTS (SELECT 1 FROM entity_governance_actions WHERE entity_id=$1 AND network=$3 AND action_ref=$4)
        ON CONFLICT (entity_id,network,action_ref) WHERE ${OPEN_TIES_SQL} DO NOTHING RETURNING id,submitted_at AS "submittedAt"`,
        [
          entityId,
          claimId,
          network,
          ref,
          input.statement,
          input.evidenceUrl ?? null,
        ],
      );
      if (!row)
        throw new ConflictException(
          'This action is already tied or has an open request',
        );
      return pending({ ...row, ref, title: action.title });
    });
  }

  async openForManager(slug: string, stakeKey: string) {
    return this.db.transaction('REPEATABLE READ', async (m) => {
      const { entityId } = await this.managed(m, slug, stakeKey);
      const rows = await m.query<PendingRow[]>(PENDING_TIES_SQL, [
        this.network(),
        entityId,
      ]);
      return rows.map(pending);
    });
  }

  async list(
    reviewer: Reviewer,
    id: string | null = null,
  ): Promise<ReviewActionTie[]> {
    const rows = await this.db.query<QueueRow[]>(REVIEW_TIES_SQL, [
      reviewer.network,
      id,
    ]);
    return rows.map((row) => {
      const summary = pending(row);
      return {
        ...summary,
        entity: reviewEntity(row.entity),
        action: {
          ...summary.action,
          kind: row.kind,
          submittedAt: row.actionSubmittedAt?.toISOString() ?? null,
          authors: row.authors,
          tiedEntities: row.tiedEntities,
        },
        statement: row.statement,
        evidenceUrl: row.evidenceUrl,
        chain: {
          returnAddress: row.returnAddress,
          linkInForce: row.linkInForce,
        },
      };
    });
  }

  async detail(id: string, reviewer: Reviewer) {
    const [item] = await this.list(reviewer, id);
    if (!item) throw new NotFoundException();
    return item;
  }

  async decide(id: string, input: DecideTieRequest, reviewer: Reviewer) {
    const args = [id, reviewer.network];
    const [request] = await this.db.query<{ entityId: string; ref: string }[]>(
      `SELECT entity_id AS "entityId",action_ref AS ref
      FROM entity_tie_requests WHERE id=$1 AND network=$2 AND ${OPEN_TIES_SQL}`,
      args,
    );
    if (!request) throw new NotFoundException();
    const { entityId, ref } = request;
    const tying = input.decision === 'tie';
    const reason = input.reason ?? 'Tie request approved';
    return this.writer.decide(
      entityId,
      reviewer,
      tying ? 'action_tied' : 'tie_refused',
      reason,
      { kind: 'action', actionRef: ref, requestId: id },
      async (m) => {
        // Do not decide a request whose entity or action changed after the initial lookup.
        const [changed] = await m.query<unknown[]>(
          `WITH changed AS (UPDATE entity_tie_requests SET state=$5,decided_at=clock_timestamp()
        WHERE id=$1 AND network=$2 AND entity_id=$3 AND action_ref=$4 AND ${OPEN_TIES_SQL} RETURNING id) SELECT id FROM changed`,
          [...args, entityId, ref, tying ? 'tied' : 'refused'],
        );
        if (!changed) throw new NotFoundException();
        const action = await readAction(m, ref);
        const title = action.recordTitle;
        const recipients = await EntityMessages.managers(m, [entityId]);
        if (!tying) {
          await EntityMessages.queue(m, 'tie_refused', recipients, {
            title,
            reason,
          });
          return;
        }
        if (!action.indexed)
          throw new NotFoundException(
            'Governance action not found on this network',
          );
        await m.query(
          'DELETE FROM entity_untied_actions WHERE entity_id=$1 AND network=$2 AND action_ref=$3',
          [entityId, reviewer.network, ref],
        );
        const [inserted] = await m.query<unknown[]>(
          `INSERT INTO entity_governance_actions(entity_id,network,action_ref,basis,recorded_on,evidence)
        VALUES($1,$2,$3,'lido_nation',$4::date,$5) ON CONFLICT DO NOTHING RETURNING entity_id`,
          [
            entityId,
            reviewer.network,
            ref,
            await EntityMessages.today(m),
            `Reviewed request ${id}`,
          ],
        );
        if (!inserted)
          throw new ConflictException('This action is already tied');
        await EntityMessages.queue(m, 'action_tied', recipients, { title });
        return { key: 'action_tied', params: { title } };
      },
    );
  }

  untie(
    entityId: string,
    actionId: string,
    reason: string,
    reviewer: Reviewer,
  ) {
    const ref = resolveActionId(actionId);
    const args = [entityId, reviewer.network, ref];
    return this.writer.decide(
      entityId,
      reviewer,
      'action_untied',
      reason,
      { kind: 'action', actionRef: ref },
      async (m) => {
        const [removed] = await m.query<unknown[]>(
          `WITH removed AS (DELETE FROM entity_governance_actions
        WHERE entity_id=$1 AND network=$2 AND action_ref=$3 RETURNING entity_id) SELECT entity_id FROM removed`,
          args,
        );
        if (!removed) throw new NotFoundException();
        // Write the entity lock row as well: a concurrent repeatable-read importer must retry rather than see a stale tombstone snapshot.
        await m.query(
          'UPDATE entities SET approved_claim_count=approved_claim_count WHERE id=$1',
          [entityId],
        );
        await m.query(
          'INSERT INTO entity_untied_actions(entity_id,network,action_ref,reason) VALUES($1,$2,$3,$4)',
          [...args, reason],
        );
        const { recordTitle: title } = await readAction(m, ref);
        await EntityMessages.queue(
          m,
          'action_untied',
          await EntityMessages.managers(m, [entityId]),
          { title, reason, date: await EntityMessages.today(m) },
        );
        return { key: 'action_untied', params: { title, reason } };
      },
    );
  }
}
