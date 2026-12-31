import { syncedProposalId } from '../actions-proposals/synced-proposal.contract';
import {
  HttpException,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { inBatches } from 'src/common/in-batches';
import {
  proposalListRowSchema,
  type ProposalListRow,
} from 'src/actions-proposals/proposal-list.contract';
import {
  GatewayActions,
  type GatewayAction,
} from 'src/governance/gateway-actions';
import { gatewayFailureReason } from 'src/governance/gateway-failure';
import { GovernanceService } from 'src/governance/governance.service';
import { actionTreasury } from 'src/governance-actions/governance-action-funding';
import { readRowsWithChainFigures } from 'src/treasury-contracts/treasury-figures.service';
import { contractFigures } from 'src/treasury-contracts/contract-figures';
import { readTreasuryRecord } from 'src/treasury-contracts/treasury-record.reader';
import { readActionRecord } from 'src/governance-actions/action-record';
import { publicActionType } from 'src/governance-actions/governance-actions.schemas';
import type { IndexedAction } from 'src/governance-actions/governance-action-record.sql';
import type { AwardSource, EntityFunds } from './entity-funds.contract';
import {
  actionPart,
  entityFunds,
  proposalPart,
  sharedPart,
  type FundsPart,
  type SuppliedFigure,
  type UsdmAgreement,
} from './entity-funds';

export type EntityNetwork = 'mainnet' | 'preview' | 'preprod';

/** The network this deployment serves; the funding records are mainnet's. */
export function entityNetwork(
  value = process.env.CARDANO_NETWORK,
): EntityNetwork {
  return value === 'preview' || value === 'preprod' ? value : 'mainnet';
}

const logger = new Logger('EntityFunds');

const unknownPart: FundsPart = {
  awarded: { availability: 'not published' },
  distributed: { availability: 'not published' },
  returned: { availability: 'not published' },
};

/**
 * Every directory page reads each tied treasury action from the gateway. Successful reads are
 * kept briefly so a busy page does not spend the gateway budget, and at most a few run at once.
 */
const PART_TTL_MS = 5 * 60 * 1000;
/** An older read still answers for this long, while the service reads it again. */
const PART_KEEP_MS = 60 * 60 * 1000;
const PART_CONCURRENCY = 6;
export type EntityFundsCache = Map<
  string,
  { at: number; part: FundsPart | null }
>;

/** Reads Awarded, Distributed and Returned for each entity; unknown ids are absent. */
export async function readEntityFunds(
  db: Pick<DataSource, 'query'>,
  gateway: GatewayActions,
  entityIds: string[],
  network: EntityNetwork,
  chainEpoch: number | null,
  /** Recent action reads, kept by the service; a direct call reads everything. */
  partCache: EntityFundsCache = new Map(),
  /** Takes the refs answered from an older read; without it they are read again now. */
  onStale?: (refs: string[], chainEpoch: number | null) => void,
): Promise<Map<string, EntityFunds>> {
  const ids = [...new Set(entityIds)];
  const result = new Map<string, EntityFunds>();
  if (!ids.length) return result;
  const reads = [
    () =>
      db.query<Array<{ id: string; groups: string[] }>>(
        `SELECT e.id,ARRAY(SELECT g.group_slug FROM entity_groups g WHERE g.entity_id=e.id ORDER BY g.group_slug) AS groups
      FROM entities e WHERE e.id=ANY($1::text[])`,
        [ids],
      ),
    () =>
      db.query<
        Array<{ entity_id: string; action_ref: string; shared: boolean }>
      >(
        // Only the recipient's tie carries money; an administrator's tie neither counts nor shares.
        `SELECT t.entity_id,t.action_ref,EXISTS(SELECT 1 FROM entity_governance_actions o
        WHERE o.network=t.network AND o.action_ref=t.action_ref AND o.entity_id<>t.entity_id AND o.role='recipient') AS shared
      FROM entity_governance_actions t
      WHERE t.entity_id=ANY($1::text[]) AND t.network=$2 AND t.role='recipient' ORDER BY t.entity_id,t.action_ref`,
        [ids, network],
      ),
    () =>
      db.query<
        Array<{
          entity_id: string;
          proposal_id: string;
          shared: boolean;
          submitted: boolean;
          rows: unknown[];
        }>
      >(
        // Each round of the tied groups is opened once, however many proposals are tied to it.
        `WITH listed AS MATERIALIZED (
        SELECT c.group_slug,r AS row,r->>'id' AS id,COALESCE(r->'detail'->'legacyIds','[]'::jsonb) AS legacy_ids
        FROM funding_cycles c
        CROSS JOIN LATERAL jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) r
        WHERE c.group_slug IN (SELECT t.proposal_source FROM entity_proposals t
          WHERE t.entity_id=ANY($1::text[]) AND t.network=$2))
      SELECT p.entity_id,p.proposal_id,EXISTS(SELECT 1 FROM entity_proposals o WHERE o.network=p.network
        AND o.proposal_source=p.proposal_source AND o.proposal_id=p.proposal_id AND o.entity_id<>p.entity_id) AS shared,
      EXISTS(SELECT 1 FROM budget_upstream_proposal u WHERE u.group_slug=p.proposal_source
        AND (u.module_proposal_id=p.proposal_id OR u.ballot_proposal_id=p.proposal_id)
        AND u.payload->>'draft' IS DISTINCT FROM 'true') AS submitted,
      ARRAY(SELECT l.row FROM listed l WHERE l.group_slug=p.proposal_source
        AND (l.id=p.proposal_id OR l.legacy_ids ? p.proposal_id)) AS rows
      FROM entity_proposals p WHERE p.entity_id=ANY($1::text[]) AND p.network=$2
        AND NOT EXISTS(SELECT 1 FROM entity_groups g WHERE g.entity_id=p.entity_id)
      ORDER BY p.entity_id,p.proposal_source,p.proposal_id`,
        [ids, network],
      ),
    () =>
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
  ] as const;
  // One transaction connection cannot execute concurrent pg client queries.
  const [entities, actionTies, proposalTies, supplied] =
    db instanceof DataSource
      ? await Promise.all([reads[0](), reads[1](), reads[2](), reads[3]()])
      : [
          await reads[0](),
          await reads[1](),
          await reads[2](),
          await reads[3](),
        ];

  const grouped = new Set(
    entities.filter((e) => e.groups.length).map((e) => e.id),
  );
  const refs = [
    ...new Set(
      actionTies
        .filter((t) => !grouped.has(t.entity_id))
        .map((t) => t.action_ref),
    ),
  ];
  const now = Date.now();
  const actionParts = new Map<string, FundsPart | null>();
  const stale: string[] = [];
  for (const ref of refs) {
    const hit = partCache.get(partKey(network, chainEpoch, ref));
    if (!hit || now - hit.at >= (onStale ? PART_KEEP_MS : PART_TTL_MS))
      continue;
    actionParts.set(ref, hit.part);
    if (now - hit.at >= PART_TTL_MS) stale.push(ref);
  }
  if (stale.length) onStale?.(stale, chainEpoch);
  const read = await readActionParts(
    db,
    gateway,
    refs.filter((ref) => !actionParts.has(ref)),
    network,
    chainEpoch,
    partCache,
  );
  for (const [ref, part] of read) actionParts.set(ref, part);
  const actionTiesOf = groupByEntity(actionTies);
  const suppliedOf = groupByEntity(supplied);
  // Only an action that moves treasury money (or is not indexed yet) stands in for its proposals.
  const countedOf = (entityId: string) =>
    new Set(
      (actionTiesOf.get(entityId) ?? [])
        .filter((t) => actionParts.get(t.action_ref) !== null)
        .map((t) => t.action_ref),
    );
  const proposals = proposalTies.map((tie) => ({ tie, row: tiedRow(tie) }));
  // A proposal carried by a tied action is counted once, at the action's figure.
  const own = proposals.filter(
    ({ tie, row }) =>
      row &&
      !tie.shared &&
      !(row.action && countedOf(tie.entity_id).has(row.action.id)),
  );
  const figures = await readRowsWithChainFigures(
    db,
    own.map(({ row }) => row),
  );
  const liveRows = new Map(own.map(({ tie }, i) => [tie, figures[i]]));
  const proposalsOf = groupByEntity(
    proposals.map(({ tie, row }) => ({
      entity_id: tie.entity_id,
      tie,
      row: liveRows.get(tie) ?? row,
    })),
  );

  const owners = await readOwners(
    db,
    network,
    [...actionParts.values(), ...figures.map(proposalPart)].flatMap((part) =>
      part ? actionsBehind(part) : [],
    ),
  );

  for (const entity of entities) {
    if (grouped.has(entity.id)) {
      result.set(entity.id, entityFunds([], [], entity.groups));
      continue;
    }
    const ties = actionTiesOf.get(entity.id) ?? [];
    const counted = countedOf(entity.id);
    const parts: FundsPart[] = ties.flatMap((t): FundsPart[] => {
      const part = actionParts.get(t.action_ref);
      if (!part) return [];
      return [
        {
          ...(t.shared ? sharedPart(part) : part),
          from: { kind: 'action', id: t.action_ref, title: null },
        },
      ];
    });
    const agreements: UsdmAgreement[] = [];
    for (const { tie, row } of proposalsOf.get(entity.id) ?? []) {
      // A budget proposal that was only submitted off-chain asked for funds; it holds no award.
      // A tie to an ID nobody submitted is still unknown, so a typo cannot hide a missing award.
      if (!row && tie.submitted && syncedProposalId.test(tie.proposal_id))
        continue;
      if (row?.action && counted.has(row.action.id)) continue;
      const from: AwardSource = {
        kind: 'proposal',
        id: row?.id ?? tie.proposal_id,
        title: row?.title ?? null,
      };
      if (row?.agreement?.currency === 'USDM') {
        agreements.push({
          agreement: row.agreement,
          shared: tie.shared,
          from,
        });
        continue;
      }
      const part = row && proposalPart(row);
      parts.push({
        ...(tie.shared ? sharedPart(part) : (part ?? unknownPart)),
        from,
      });
    }
    result.set(
      entity.id,
      entityFunds(
        parts,
        (suppliedOf.get(entity.id) ?? []).map((s) => ({
          figure: s.figure,
          amountLovelace: s.amount,
          recordedOn: s.recorded_on,
        })),
        [],
        (ref) => owners.get(ref) === entity.id,
        agreements,
      ),
    );
  }
  return result;
}

const partKey = (
  network: EntityNetwork,
  chainEpoch: number | null,
  ref: string,
) => `${network}:${chainEpoch}:${ref}`;

/** Reads each action from the gateway and keeps it; a transaction reads one at a time. */
async function readActionParts(
  db: Pick<DataSource, 'query'>,
  gateway: GatewayActions,
  refs: string[],
  network: EntityNetwork,
  chainEpoch: number | null,
  partCache: EntityFundsCache,
): Promise<Map<string, FundsPart | null>> {
  const parts = new Map<string, FundsPart | null>();
  if (!refs.length) return parts;
  const tied = await gatewayRead(() => gateway.byIds(refs));
  const size = db instanceof DataSource ? PART_CONCURRENCY : 1;
  await inBatches(refs, size, async (ref) => {
    const part = await readActionPart(
      db,
      gateway,
      ref,
      tied.get(ref.toLowerCase()) ?? null,
      chainEpoch,
      network,
    );
    parts.set(ref, part);
    // An action the gateway could not place is read again next time.
    if (part !== unknownPart)
      partCache.set(partKey(network, chainEpoch, ref), {
        at: Date.now(),
        part,
      });
  });
  return parts;
}

/** Every action that shares a project or a whole contract with this part. */
const actionsBehind = ({ distributed, contracts = [] }: FundsPart) => [
  ...(distributed.availability === 'projects'
    ? distributed.projects.flatMap(({ contract }) => contract.sharedWith ?? [])
    : []),
  ...contracts.flatMap(({ actions }) => actions),
];

/** The entity each action belongs to. Absent when nobody, or more than one, is tied to it. */
export async function readOwners(
  db: Pick<DataSource, 'query'>,
  network: EntityNetwork,
  refs: string[],
): Promise<Map<string, string>> {
  if (!refs.length) return new Map();
  const rows = await db.query<Array<{ action_ref: string; owner: string }>>(
    `WITH carried AS MATERIALIZED (
       SELECT c.group_slug,r->'action'->>'id' AS action_ref,r->>'id' AS id,
         COALESCE(r->'detail'->'legacyIds','[]'::jsonb) AS legacy_ids
       FROM funding_cycles c
       CROSS JOIN LATERAL jsonb_array_elements(COALESCE(c.record->'proposalList'->'rows','[]'::jsonb)) r
       WHERE r->'action'->>'id'=ANY($1::text[]))
     SELECT action_ref,min(entity_id) AS owner FROM (
       SELECT action_ref,entity_id FROM entity_governance_actions
       WHERE network=$2 AND role='recipient' AND action_ref=ANY($1::text[])
       UNION
       SELECT c.action_ref,p.entity_id FROM carried c JOIN entity_proposals p
         ON p.proposal_source=c.group_slug AND (p.proposal_id=c.id OR c.legacy_ids ? p.proposal_id)
       WHERE p.network=$2
     ) tied GROUP BY action_ref HAVING count(*)=1`,
    [[...new Set(refs)], network],
  );
  return new Map(rows.map(({ action_ref, owner }) => [action_ref, owner]));
}

/** The one stored row a tie names, or undefined when no cycle lists it. */
function tiedRow(tie: { rows: unknown[] }): ProposalListRow | undefined {
  const rows = tie.rows.map((row) => {
    const parsed = proposalListRowSchema.safeParse(row);
    if (!parsed.success)
      throw new ServiceUnavailableException(
        'The cycle proposal snapshot is invalid.',
      );
    return parsed.data;
  });
  if (rows.length > 1)
    throw new ServiceUnavailableException('Proposal membership is ambiguous.');
  return rows[0];
}

export function groupByEntity<T extends { entity_id: string }>(rows: T[]) {
  const byEntity = new Map<string, T[]>();
  for (const row of rows) {
    const list = byEntity.get(row.entity_id);
    if (list) list.push(row);
    else byEntity.set(row.entity_id, [row]);
  }
  return byEntity;
}

/** A gateway read whose non-HTTP failure is reported as entity funding being unavailable. */
async function gatewayRead<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof HttpException) throw error;
    logger.warn(
      `Entity funding action unavailable (${gatewayFailureReason(error)})`,
    );
    throw new ServiceUnavailableException('Entity funding is unavailable.');
  }
}

/** Null for an action that moves no treasury money; unknown when the ledger does not have it. */
async function readActionPart(
  db: Pick<DataSource, 'query'>,
  gateway: GatewayActions,
  ref: string,
  found: GatewayAction | null,
  chainEpoch: number | null,
  network: EntityNetwork,
): Promise<FundsPart | null> {
  if (!found) return unknownPart;
  if (publicActionType.get(found.governance_type) !== 'treasury-withdrawal')
    return null;
  const action: IndexedAction | null = await gatewayRead(() =>
    readActionRecord(gateway, ref.toLowerCase(), chainEpoch),
  );
  if (!action?.updated_at) return unknownPart;
  const record =
    network === 'mainnet' ? await readTreasuryRecord(db, [ref]) : null;
  const treasury = actionTreasury(action, record);
  if (!treasury) return null;
  const whole =
    record?.matches.filter(({ tracking }) => tracking === 'contract') ?? [];
  return {
    ...actionPart(
      treasury,
      new Date(action.updated_at).toISOString().slice(0, 10),
    ),
    contracts: whole.map(({ instanceId }) => ({
      figures: contractFigures(record, instanceId),
      actions:
        record.contracts.find((c) => c.instanceId === instanceId)?.actions ??
        [],
    })),
  };
}

@Injectable()
export class EntityFundsService implements OnApplicationBootstrap {
  private readonly partCache: EntityFundsCache = new Map();
  /** The refs being read again behind an answer. */
  private readonly refreshing = new Set<string>();

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly governance: GovernanceService,
    private readonly gateway: GatewayActions,
  ) {}

  /** Reads every action once at the start, so the first directory page does not wait for them. */
  onApplicationBootstrap() {
    void this.db
      .query<Array<{ id: string }>>('SELECT id FROM entities')
      .then((rows) => this.read(rows.map(({ id }) => id)))
      .catch((error: unknown) =>
        logger.warn(
          `Entity funds were not read at the start: ${error instanceof Error ? error.message : 'unknown error'}`,
        ),
      );
  }

  async read(
    entityIds: string[],
    network = entityNetwork(),
    snapshot?: { db: Pick<DataSource, 'query'>; chainEpoch: number | null },
  ): Promise<Map<string, EntityFunds>> {
    return readEntityFunds(
      snapshot?.db ?? this.db,
      this.gateway,
      entityIds,
      network,
      snapshot ? snapshot.chainEpoch : await this.governance.getChainEpoch(),
      this.partCache,
      (refs, chainEpoch) => void this.refresh(refs, network, chainEpoch),
    );
  }

  /** Outside any caller's transaction, which has ended by the time this reads. */
  private async refresh(
    refs: string[],
    network: EntityNetwork,
    chainEpoch: number | null,
  ) {
    const due = refs.filter((ref) => !this.refreshing.has(ref));
    if (!due.length) return;
    for (const ref of due) this.refreshing.add(ref);
    try {
      await readActionParts(
        this.db,
        this.gateway,
        due,
        network,
        chainEpoch,
        this.partCache,
      );
    } catch (error) {
      logger.warn(
        `Entity funds keep an older read: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    } finally {
      for (const ref of due) this.refreshing.delete(ref);
    }
  }
}
