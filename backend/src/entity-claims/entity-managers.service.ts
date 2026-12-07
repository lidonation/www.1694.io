import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { EntityMessages } from '../entity-messages/entity-messages';
import type {
  MessageLocale,
  MessageRecipient,
} from '../entity-messages/entity-message.contract';
import { ENTITY_NAME_SQL } from '../entity-registry/entities.sql';
import { EntityRecordsRepository } from '../entity-registry/entity-records.repository';
import type { Reviewer } from '../entity-review/entity-review.contract';
import type {
  EndedManager,
  EntityClaimEndedBy,
  RemoveManager,
} from './entity-claims.contract';

/** Spec 18 section 6.3: what a profile's waiting changes are closed with when no one manages it. */
export const NO_MANAGER_REASON = 'No one manages this profile now';

type Ending = {
  entityId: string;
  /** The approved claim to end: by its id (a reviewer) or by its account (the manager). */
  claim: { id: string } | { stakeKey: string };
  by: EntityClaimEndedBy;
  reason: string | null;
};
type Ended = EndedManager & { recordId: string };

/** The Record entry for each ending: who ended the claim, and whether it was the last manager. */
const RECORD_KEYS = {
  'Lido Nation': { last: 'last_manager_removed', other: 'manager_removed' },
  'The entity': { last: 'last_manager_stopped', other: 'manager_stopped' },
} as const satisfies Record<
  EntityClaimEndedBy,
  Record<'last' | 'other', string>
>;

/** Ends approved claims: a manager who stops, or one a reviewer removes (spec 18 decisions 12 and 15). */
@Injectable()
export class EntityManagersService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async remove(
    entityId: string,
    claimId: string,
    reviewer: Reviewer,
    input: RemoveManager,
  ): Promise<EndedManager> {
    return this.db.transaction(async (m) => {
      const ended = await this.end(m, {
        entityId,
        claim: { id: claimId },
        by: 'Lido Nation',
        reason: input.reason,
      });
      await m.query(
        `INSERT INTO entity_review_audit(entity_id,network,reviewer_stake_address,decision,reason,details,record_id)
        VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)`,
        [
          entityId,
          reviewer.network,
          reviewer.stakeKey,
          RECORD_KEYS['Lido Nation'][ended.lastManager ? 'last' : 'other'],
          input.reason,
          JSON.stringify({ claimId }),
          ended.recordId,
        ],
      );
      return result(ended);
    });
  }

  async leave(slug: string, stakeKey: string): Promise<EndedManager> {
    return this.db.transaction(async (m) => {
      const [entity] = await m.query<{ id: string }[]>(
        'SELECT entity_id AS id FROM entity_slugs WHERE slug=$1',
        [slug],
      );
      if (!entity) throw new NotFoundException();
      return result(
        await this.end(m, {
          entityId: entity.id,
          claim: { stakeKey },
          by: 'The entity',
          reason: null,
        }),
      );
    });
  }

  /** One transaction: the claim, the count, the Record entry and the messages; the entity is locked before the claim, as approval does. */
  private async end(m: EntityManager, ending: Ending): Promise<Ended> {
    const [entity] = await m.query<{ name: string }[]>(
      `SELECT ${ENTITY_NAME_SQL} AS name FROM entities e WHERE e.id=$1 FOR UPDATE OF e`,
      [ending.entityId],
    );
    if (!entity) throw new NotFoundException();
    const [column, value] =
      'id' in ending.claim
        ? ['id=$2::uuid', ending.claim.id]
        : ['stake_key=$2', ending.claim.stakeKey];
    const [claim] = await m.query<
      { id: string; email: string; locale: MessageLocale }[]
    >(
      `SELECT id::text, email, message_locale AS locale FROM entity_claims
       WHERE entity_id=$1 AND state='approved' AND ${column} FOR UPDATE`,
      [ending.entityId, value],
    );
    if (!claim) throw new NotFoundException();
    await m.query(
      `UPDATE entity_claims SET state='ended',ended_at=clock_timestamp(),ended_by=$2,end_reason=$3 WHERE id=$1`,
      [claim.id, ending.by, ending.reason],
    );
    const [{ count }] = await m.query<{ count: number }[]>(
      `WITH changed AS (UPDATE entities SET approved_claim_count=approved_claim_count-1
        WHERE id=$1 RETURNING approved_claim_count) SELECT approved_claim_count AS count FROM changed`,
      [ending.entityId],
    );
    const last = count === 0;
    if (last)
      await m.query(
        `UPDATE entity_detail_changes SET state='declined',decided_at=clock_timestamp(),reason=$2
         WHERE entity_id=$1 AND state='pending'`,
        [ending.entityId, NO_MANAGER_REASON],
      );
    const removed = ending.by === 'Lido Nation';
    const record = await new EntityRecordsRepository(m).appendTemplate(
      ending.entityId,
      { key: RECORD_KEYS[ending.by][last ? 'last' : 'other'], params: {} },
    );
    const date = await EntityMessages.today(m);
    const self: MessageRecipient[] = [
      {
        kind: 'manager',
        reference: claim.id,
        email: claim.email,
        locale: claim.locale,
      },
    ];
    const others = last
      ? []
      : await EntityMessages.managers(m, [ending.entityId]);
    const values = { entity: entity.name, date };
    if (removed) {
      await EntityMessages.queue(m, 'manager_removed', self, {
        ...values,
        reason: ending.reason,
      });
      await EntityMessages.queue(m, 'manager_removed_other', others, values);
    } else if (last) {
      await EntityMessages.queue(m, 'last_manager_stopped', self, values);
    } else {
      await EntityMessages.queue(m, 'manager_stopped_other', others, values);
    }
    return {
      claimId: claim.id,
      lastManager: last,
      managers: count,
      recordId: record.id,
    };
  }
}

const result = ({ claimId, lastManager, managers }: Ended): EndedManager => ({
  claimId,
  lastManager,
  managers,
});
