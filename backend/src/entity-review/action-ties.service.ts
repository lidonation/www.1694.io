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
import { DROP_UNHELD_WORK_LINKS_SQL } from '../entity-registry/entity-work.sql';
import {
  actionSummary,
  readActionDisplay,
  readActionDisplayOrUnknown,
  type ActionDisplay,
} from '../entity-wallet-links/entity-wallet-links.public';
import { GatewayActions } from '../governance/gateway-actions';
import {
  canonicalActionId,
  resolveActionId,
} from '../proposals/proposal-votes.service';
import type {
  DecideTieRequest,
  PendingActionTie,
  ReviewActionTie,
  ReviewTieRequest,
  SentWorkRequest,
  SubmitActionTie,
  SubmitTieRequest,
} from './action-ties.contract';
import {
  OPEN_TIES_SQL,
  PENDING_TIES_SQL,
  REVIEW_TIES_SQL,
} from './action-ties.sql';
import type { Reviewer } from './entity-review.contract';
import { EntityReviewWriter } from './entity-review.writer';
import {
  WorkRequestsService,
  type OpenWorkRequest,
  type WorkQueueRow,
} from './work-requests.service';
import { reviewEntity, type StoredReviewEntity } from './review-entity';

type PendingRow = {
  id: string;
  ref: string;
  submittedAt: Date;
};
type ActionQueueRow = PendingRow & {
  kind: 'action';
  entity: StoredReviewEntity;
  linkedAddresses: string[];
  tiedEntities: ReviewActionTie['action']['tiedEntities'];
  statement: string;
  evidenceUrl: string | null;
};
type QueueRow = ActionQueueRow | WorkQueueRow;
type OpenRequest =
  { kind: 'action'; entityId: string; ref: string } | OpenWorkRequest;
const isAction = (row: QueueRow): row is ActionQueueRow =>
  row.kind === 'action';

function pending(row: PendingRow, actions: ActionDisplay): PendingActionTie {
  return {
    id: row.id,
    submittedAt: row.submittedAt.toISOString(),
    action: actionSummary({ ref: row.ref, title: actions.title(row.ref) }),
  };
}

@Injectable()
export class ActionTiesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly writer: EntityReviewWriter,
    private readonly gateway: GatewayActions,
    private readonly work: WorkRequestsService,
  ) {}

  /** Whether the ledger has the action, and the title a Record or message names: its trimmed title, else its CIP-129 ID. */
  private async readAction(ref: string) {
    const actions = await readActionDisplay(this.gateway, [ref]);
    return {
      known: actions.summary(ref) !== null,
      actions,
      recordTitle: actions.title(ref)?.trim() || canonicalActionId(ref),
    };
  }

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
      `SELECT e.id FROM entities e
      WHERE e.id=entity_by_slug($1)${lock ? ' FOR UPDATE OF e' : ''}`,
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

  async submit(
    slug: string,
    stakeKey: string,
    input: SubmitTieRequest,
  ): Promise<PendingActionTie | SentWorkRequest> {
    await this.managed(this.db, slug, stakeKey);
    const network = this.network();
    await consumeEntityClaimRate(this.db, stakeKey, 'tie_request');
    if ('kind' in input) {
      const checked = await this.work.check(slug, network, input);
      return this.db.transaction(async (m) => {
        const claim = await this.managed(m, slug, stakeKey, true);
        return this.work.insert(m, { ...claim, network }, input, checked);
      });
    }
    return this.submitAction(slug, stakeKey, network, input);
  }

  private async submitAction(
    slug: string,
    stakeKey: string,
    network: Reviewer['network'],
    input: SubmitActionTie,
  ): Promise<PendingActionTie> {
    const ref = resolveActionId(input.actionId);
    const action = await this.readAction(ref);
    if (!action.known)
      throw new NotFoundException(
        'Governance action not found on this network',
      );
    return this.db.transaction(async (m) => {
      const { entityId, claimId } = await this.managed(m, slug, stakeKey, true);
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
      return pending({ ...row, ref }, action.actions);
    });
  }

  async openForManager(slug: string, stakeKey: string) {
    const rows = await this.db.transaction('REPEATABLE READ', async (m) => {
      const { entityId } = await this.managed(m, slug, stakeKey);
      return m.query<PendingRow[]>(PENDING_TIES_SQL, [
        this.network(),
        entityId,
      ]);
    });
    const actions = await readActionDisplayOrUnknown(
      this.gateway,
      rows.map((row) => row.ref),
    );
    return rows.map((row) => pending(row, actions));
  }

  async list(
    reviewer: Reviewer,
    id: string | null = null,
  ): Promise<ReviewTieRequest[]> {
    const rows = await this.db.query<QueueRow[]>(REVIEW_TIES_SQL, [
      reviewer.network,
      id,
    ]);
    const [ties, requests] = await Promise.all([
      this.reviewActions(rows.filter(isAction)),
      this.work.describe(rows.filter((row) => !isAction(row))),
    ]);
    const items = new Map(
      [...ties, ...requests].map((item) => [item.id, item] as const),
    );
    return rows.map((row) => items.get(row.id));
  }

  private async reviewActions(
    rows: ActionQueueRow[],
  ): Promise<ReviewActionTie[]> {
    // The return address and link in force decide a tie, so the queue waits for the gateway.
    const actions = await readActionDisplay(
      this.gateway,
      rows.map((row) => row.ref),
    );
    return rows.map((row) => {
      const summary = pending(row, actions);
      const chain = actions.summary(row.ref);
      const returnAddress = chain?.returnAddress ?? null;
      return {
        ...summary,
        kind: row.kind,
        entity: reviewEntity(row.entity),
        action: {
          ...summary.action,
          kind: chain?.type ?? null,
          submittedAt: chain?.submittedAt ?? null,
          authors: chain?.authors ?? [],
          tiedEntities: row.tiedEntities,
        },
        statement: row.statement,
        evidenceUrl: row.evidenceUrl,
        chain: {
          returnAddress,
          linkInForce:
            returnAddress !== null &&
            row.linkedAddresses.includes(returnAddress),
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
    const [request] = await this.db.query<OpenRequest[]>(
      `SELECT id,kind,entity_id AS "entityId",action_ref AS ref,evidence_url AS "evidenceUrl",
        jsonb_build_object('kind',work_kind,'ref',work_ref,'title',work_title) AS work,
        CASE WHEN award_id IS NOT NULL THEN
          jsonb_build_object('awardSource',award_source,'awardId',award_id,'title',award_title) END AS award
      FROM entity_tie_requests WHERE id=$1 AND network=$2 AND ${OPEN_TIES_SQL}`,
      [id, reviewer.network],
    );
    if (!request) throw new NotFoundException();
    const close = async (m: EntityManager) => {
      // Do not decide a request whose entity changed, or that was decided, after the lookup.
      const [changed] = await m.query<unknown[]>(
        `WITH changed AS (UPDATE entity_tie_requests SET state=$4,decided_at=clock_timestamp()
        WHERE id=$1 AND network=$2 AND entity_id=$3 AND ${OPEN_TIES_SQL} RETURNING id) SELECT id FROM changed`,
        [
          id,
          reviewer.network,
          request.entityId,
          input.decision === 'tie' ? 'tied' : 'refused',
        ],
      );
      if (!changed) throw new NotFoundException();
    };
    if (request.kind !== 'action')
      return this.work.decide(request, input, reviewer, close);
    const { entityId, ref } = request;
    const tying = input.decision === 'tie';
    const reason = input.reason ?? 'Tie request approved';
    const action = await this.readAction(ref);
    if (tying && !action.known)
      throw new NotFoundException(
        'Governance action not found on this network',
      );
    const title = action.recordTitle;
    return this.writer.decide(
      entityId,
      reviewer,
      tying ? 'action_tied' : 'tie_refused',
      reason,
      { kind: 'action', actionRef: ref, requestId: id },
      async (m) => {
        await close(m);
        const recipients = await EntityMessages.managers(m, [entityId]);
        if (!tying) {
          await EntityMessages.queue(m, 'tie_refused', recipients, {
            title,
            reason,
          });
          return;
        }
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

  async untie(
    entityId: string,
    actionId: string,
    reason: string,
    reviewer: Reviewer,
  ) {
    const ref = resolveActionId(actionId);
    const args = [entityId, reviewer.network, ref];
    const { recordTitle: title } = await this.readAction(ref);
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
        await m.query(DROP_UNHELD_WORK_LINKS_SQL, [entityId]);
        // Write the entity lock row as well: a concurrent repeatable-read importer must retry rather than see a stale tombstone snapshot.
        await m.query(
          'UPDATE entities SET approved_claim_count=approved_claim_count WHERE id=$1',
          [entityId],
        );
        await m.query(
          'INSERT INTO entity_untied_actions(entity_id,network,action_ref,reason) VALUES($1,$2,$3,$4)',
          [...args, reason],
        );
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
