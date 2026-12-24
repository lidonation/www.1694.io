import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { snapshotDrepAlias } from '../governance/delegator-stake.sql';
import { GatewayDReps } from '../governance/gateway-dreps';
import type { LinkDRep } from './drep-links.contract';
import type { Reviewer } from './entity-review.contract';
import { EntityReviewWriter } from './entity-review.writer';

/** #838: a reviewer links a DRep to the entity that publishes its ID, or removes the link. */
@Injectable()
export class DRepLinksService {
  constructor(
    private readonly writer: EntityReviewWriter,
    private readonly dreps: GatewayDReps,
  ) {}

  async link(entityId: string, input: LinkDRep, reviewer: Reviewer) {
    const drepId = await this.dreps.canonicalId(input.drepId);
    if (!drepId) throw new NotFoundException('DRep not found on this network');
    const { statement, evidenceUrl } = input;
    return this.writer.decide(
      entityId,
      reviewer,
      'drep_linked',
      statement,
      { kind: 'drep', drepId, evidenceUrl },
      async (m) => {
        const [linked] = await m.query<unknown[]>(
          `INSERT INTO entity_dreps(entity_id,network,drep_id,basis,recorded_on,evidence)
          VALUES($1,$2,$3,'lido_nation',CURRENT_DATE,$4) ON CONFLICT DO NOTHING RETURNING entity_id`,
          [entityId, reviewer.network, drepId, `${statement}\n${evidenceUrl}`],
        );
        if (!linked)
          throw new ConflictException(
            'This DRep is already linked to an entity',
          );
        return { key: 'drep_linked', params: { drepId } };
      },
    );
  }

  unlink(entityId: string, id: string, reason: string, reviewer: Reviewer) {
    const drepId = snapshotDrepAlias(id);
    return this.writer.decide(
      entityId,
      reviewer,
      'drep_unlinked',
      reason,
      { kind: 'drep', drepId },
      async (m) => {
        const [removed] = await m.query<unknown[]>(
          `WITH removed AS (DELETE FROM entity_dreps
          WHERE entity_id=$1 AND network=$2 AND drep_id=$3 RETURNING entity_id) SELECT entity_id FROM removed`,
          [entityId, reviewer.network, drepId],
        );
        if (!removed) throw new NotFoundException();
        return { key: 'drep_unlinked', params: { drepId, reason } };
      },
    );
  }
}
