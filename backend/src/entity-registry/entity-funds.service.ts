import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { proposalListSchema } from 'src/actions-proposals/proposal-list.contract';
import { GovernanceService } from 'src/governance/governance.service';
import {
  actionTreasury,
  readActionFunding,
} from 'src/governance-actions/governance-action-funding';
import {
  ACTION_RECORD_SQL,
  type IndexedAction,
} from 'src/governance-actions/governance-action-record.sql';
import type { EntityFunds } from './entity-funds.contract';
import {
  actionPart,
  entityFunds,
  proposalPart,
  type FundsPart,
  type SuppliedFigure,
} from './entity-funds';

export type EntityNetwork = 'mainnet' | 'preview' | 'preprod';

/** The network this deployment serves; the funding records are mainnet's. */
export function entityNetwork(
  value = process.env.CARDANO_NETWORK,
): EntityNetwork {
  return value === 'preview' || value === 'preprod' ? value : 'mainnet';
}

const unknownPart: FundsPart = {
  awarded: { availability: 'not published' },
  distributed: { availability: 'not published' },
  returned: { availability: 'not published' },
};

/** Reads Awarded, Distributed and Returned for each entity; unknown ids are absent. */
export async function readEntityFunds(
  db: DataSource,
  entityIds: string[],
  network: EntityNetwork,
  chainEpoch: number | null,
): Promise<Map<string, EntityFunds>> {
  const ids = [...new Set(entityIds)];
  const result = new Map<string, EntityFunds>();
  if (!ids.length) return result;
  const [entities, actionTies, proposalTies, supplied] = await Promise.all([
    db.query<Array<{ id: string; groups: string[] }>>(
      `SELECT e.id,ARRAY(SELECT g.group_slug FROM entity_groups g WHERE g.entity_id=e.id ORDER BY g.group_slug) AS groups
      FROM entities e WHERE e.id=ANY($1::text[])`,
      [ids],
    ),
    db.query<Array<{ entity_id: string; action_ref: string }>>(
      `SELECT entity_id,action_ref FROM entity_governance_actions
      WHERE entity_id=ANY($1::text[]) AND network=$2 ORDER BY entity_id,action_ref`,
      [ids, network],
    ),
    db.query<
      Array<{ entity_id: string; proposal_id: string; lists: unknown[] }>
    >(
      `SELECT p.entity_id,p.proposal_id,ARRAY(SELECT c.record->'proposalList' FROM funding_cycles c
        WHERE c.group_slug=p.proposal_source AND EXISTS(
          SELECT 1 FROM jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) r
          WHERE r->>'id'=p.proposal_id OR COALESCE(r->'detail'->'legacyIds','[]'::jsonb) ? p.proposal_id)
        ORDER BY c.position) AS lists
      FROM entity_proposals p WHERE p.entity_id=ANY($1::text[]) AND p.network=$2
      ORDER BY p.entity_id,p.proposal_source,p.proposal_id`,
      [ids, network],
    ),
    db.query<
      Array<{
        entity_id: string;
        figure: SuppliedFigure['figure'];
        amount: string;
        recorded_on: string;
      }>
    >(
      `SELECT DISTINCT ON (entity_id,figure) entity_id,figure,amount_lovelace::text AS amount,recorded_on::text
      FROM entity_figures WHERE entity_id=ANY($1::text[])
      ORDER BY entity_id,figure,recorded_on DESC,id DESC`,
      [ids],
    ),
  ]);
  const grouped = new Set(
    entities.filter((e) => e.groups.length).map((e) => e.id),
  );
  const actionParts = new Map<string, FundsPart | null>();
  for (const ref of new Set(
    actionTies
      .filter((t) => !grouped.has(t.entity_id))
      .map((t) => t.action_ref),
  ))
    actionParts.set(ref, await readActionPart(db, ref, chainEpoch));

  for (const entity of entities) {
    if (grouped.has(entity.id)) {
      result.set(entity.id, entityFunds([], [], entity.groups));
      continue;
    }
    const refs = new Set(
      actionTies
        .filter((t) => t.entity_id === entity.id)
        .map((t) => t.action_ref),
    );
    const parts = [...refs].flatMap((ref) => actionParts.get(ref) ?? []);
    for (const tie of proposalTies.filter((t) => t.entity_id === entity.id)) {
      const rows = tie.lists.flatMap((list) => {
        const parsed = proposalListSchema.safeParse(list);
        if (!parsed.success)
          throw new ServiceUnavailableException(
            'The cycle proposal snapshot is invalid.',
          );
        return parsed.data.rows.filter(
          (r) =>
            r.id === tie.proposal_id ||
            r.detail?.legacyIds.includes(tie.proposal_id),
        );
      });
      if (rows.length > 1)
        throw new ServiceUnavailableException(
          'Proposal membership is ambiguous.',
        );
      const row = rows[0];
      // A proposal carried by a tied action is counted once, at the action's figure.
      if (row?.action && refs.has(row.action.id)) continue;
      parts.push(row ? proposalPart(row) : unknownPart);
    }
    result.set(
      entity.id,
      entityFunds(
        parts,
        supplied
          .filter((s) => s.entity_id === entity.id)
          .map((s) => ({
            figure: s.figure,
            amountLovelace: s.amount,
            recordedOn: s.recorded_on,
          })),
      ),
    );
  }
  return result;
}

/** Null for an action that moves no treasury money; unknown when it is not indexed yet. */
async function readActionPart(
  db: DataSource,
  ref: string,
  chainEpoch: number | null,
): Promise<FundsPart | null> {
  const [hash, index] = ref.split('#');
  const [action] = await db.query<IndexedAction[]>(ACTION_RECORD_SQL, [
    chainEpoch,
    hash,
    Number(index),
  ]);
  if (!action?.updated_at) return unknownPart;
  const { proposals } = await readActionFunding(db, ref);
  const treasury = actionTreasury(action, proposals);
  return (
    treasury &&
    actionPart(treasury, new Date(action.updated_at).toISOString().slice(0, 10))
  );
}

@Injectable()
export class EntityFundsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly governance: GovernanceService,
  ) {}

  async read(
    entityIds: string[],
    network = entityNetwork(),
  ): Promise<Map<string, EntityFunds>> {
    return readEntityFunds(
      this.db,
      entityIds,
      network,
      await this.governance.getChainEpoch(),
    );
  }
}
