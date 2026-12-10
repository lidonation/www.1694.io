import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { drepIdAliasKey } from '../governance/drep-stake.util';
import {
  actionStatus,
  GatewayActions,
  type GatewayAction,
  mapBounded,
} from '../governance/gateway-actions';
import {
  GatewayVotes,
  isClosedAction,
  type GatewayVote,
} from '../governance/gateway-votes';
import type { ChainCertificate } from '../voter/chain-history.types';
import { readDelegationCertificates } from '../voter/drep-gateway-reads';
import { actionFacts, drepNameSql, type ActionFacts } from './drep-queue.store';
import type {
  DelegatorRecord,
  RecordPeriod,
  RecordStatus,
} from './delegator-record.contract';
import { readIndexedSignals, verifySignalSnapshot } from './delegator-signals';

const canonicalDrep = (id: string) => DRep.from_bech32(id).to_bech32(true);

/** A place on chain: a slot, then a transaction's position in that block. */
export interface ChainPoint {
  slot: string;
  tx_hash?: string;
  tx_index?: number;
}
type Order = (a: ChainPoint, b: ChainPoint) => Promise<number>;

const txPosition = z.object({ index: z.number().int().nonnegative() });

/**
 * Compares chain points by slot, and inside one block by transaction position.
 * Positions are read from the gateway only when slots tie, once per transaction.
 * Certificates in a transaction apply before its votes (Conway LEDGER order),
 * so a vote in the transaction that starts a period belongs to that period.
 */
export function chainOrder(
  chain: Pick<BlockfrostService, 'getTransaction'>,
): Order {
  const positions = new Map<string, Promise<number>>();
  const position = (point: ChainPoint) => {
    if (point.tx_index !== undefined) return Promise.resolve(point.tx_index);
    let held = positions.get(point.tx_hash);
    if (held === undefined) {
      held = chain
        .getTransaction(point.tx_hash)
        .then((tx) => txPosition.parse(tx).index);
      positions.set(point.tx_hash, held);
    }
    return held;
  };
  return async (a, b) => {
    if (a.slot !== b.slot) return BigInt(a.slot) < BigInt(b.slot) ? -1 : 1;
    if (a.tx_hash && a.tx_hash === b.tx_hash) return 0;
    return (await position(a)) - (await position(b));
  };
}

export interface DelegationPeriod {
  id: string;
  drep: string;
  start: ChainPoint;
  end: ChainPoint | null;
  fromEpoch: number;
  toEpoch: number | null;
}

/**
 * Newest first. A repeated delegation to the same DRep continues the open
 * period; a deregistration or an automatic option ends it.
 */
export function delegationPeriods(
  certificates: ChainCertificate[],
): DelegationPeriod[] {
  const periods: DelegationPeriod[] = [];
  for (const cert of certificates) {
    const last = periods.at(-1);
    const open = last?.end === null ? last : undefined;
    const real = !!cert.drep_id && !!cert.chain_id;
    if (open && real && open.drep === cert.drep_id) continue;
    const point = { slot: cert.slot, tx_hash: cert.tx_hash };
    if (open) {
      open.end = point;
      open.toEpoch = cert.epoch;
    }
    if (real)
      periods.push({
        id: `${cert.tx_hash}:${cert.cert_index}`,
        drep: cert.drep_id,
        start: point,
        end: null,
        fromEpoch: cert.epoch,
        toEpoch: null,
      });
  }
  return periods.reverse();
}

async function periodOf(
  order: Order,
  periods: DelegationPeriod[],
  point: ChainPoint,
  drep?: string,
): Promise<DelegationPeriod | undefined> {
  for (const p of periods) {
    if (drep !== undefined && drepIdAliasKey(p.drep) !== drep) continue;
    if (
      (await order(point, p.start)) >= 0 &&
      (p.end === null || (await order(point, p.end)) < 0)
    )
      return p;
  }
  return undefined;
}

/** The first eligible vote in a newest-first page, including votes later replaced. */
export async function periodVote(
  order: Order,
  periods: DelegationPeriod[],
  votes: GatewayVote[],
  tipSlot: string,
): Promise<{
  period: string;
  vote: GatewayVote['vote'];
  rationale: string | null;
} | null> {
  const dreps = new Set(periods.map((p) => drepIdAliasKey(p.drep)));
  for (const v of votes) {
    const drep = drepIdAliasKey(v.voter);
    if (!dreps.has(drep) || BigInt(v.slot) > BigInt(tipSlot)) continue;
    const period = await periodOf(
      order,
      periods,
      { slot: String(v.slot), tx_hash: v.tx_hash },
      drep,
    );
    if (period)
      return { period: period.id, vote: v.vote, rationale: v.anchor_url };
  }
  return null;
}

/** A rollback or a new block moved the gateway's indexed point mid-walk. */
class VoteSnapshotMoved extends Error {}

/** Times a walk restarts from the newest page after the indexed point moves. */
const SNAPSHOT_RESTARTS = 2;

/**
 * A closed action's votes are final and shared through the cache with the
 * public list, so they are read whole. An open action's votes are read newest
 * first, and older pages only until a vote in a delegation period is found.
 */
export async function readPeriodVote(
  gateway: Pick<GatewayVotes, 'actionVotes' | 'actionVotesPage'>,
  action: GatewayAction,
  order: Order,
  periods: DelegationPeriod[],
  tipSlot: string,
) {
  const oldest = periods.at(-1);
  if (!oldest) return null;
  if (isClosedAction(action))
    return periodVote(
      order,
      periods,
      [...(await gateway.actionVotes(action, 'drep'))].reverse(),
      tipSlot,
    );
  for (let restarts = 0; ; restarts++) {
    try {
      return await walkPeriodVote(
        gateway,
        action,
        order,
        periods,
        BigInt(oldest.start.slot),
        tipSlot,
      );
    } catch (error) {
      if (
        !(error instanceof VoteSnapshotMoved) ||
        restarts >= SNAPSHOT_RESTARTS
      )
        throw error;
    }
  }
}

async function walkPeriodVote(
  gateway: Pick<GatewayVotes, 'actionVotesPage'>,
  action: GatewayAction,
  order: Order,
  periods: DelegationPeriod[],
  firstSlot: bigint,
  tipSlot: string,
) {
  const seen = new Set<string>();
  let after: string | undefined;
  let firstIndexedSlot: number | undefined;
  for (;;) {
    const { rows, nextCursor, indexedSlot } = await gateway.actionVotesPage(
      action,
      'drep',
      { after },
    );
    // An incomplete view cannot establish which vote was latest (or absent).
    if (BigInt(indexedSlot) < BigInt(tipSlot))
      throw new Error('Action votes are behind the record snapshot');
    if (firstIndexedSlot !== undefined && indexedSlot !== firstIndexedSlot)
      throw new VoteSnapshotMoved('Action vote snapshot changed');
    firstIndexedSlot = indexedSlot;
    const vote = await periodVote(order, periods, rows, tipSlot);
    if (vote) return vote;
    const last = rows.at(-1);
    if (!nextCursor || (last && BigInt(last.slot) < firstSlot)) return null;
    if (seen.has(nextCursor)) throw new Error('Repeated action vote cursor');
    seen.add(nextCursor);
    after = nextCursor;
  }
}

@Injectable()
export class DelegatorRecordService {
  private readonly logger = new Logger(DelegatorRecordService.name);

  constructor(
    private readonly db: DataSource,
    private readonly chain: BlockfrostService,
    private readonly gateway: GatewayActions,
    private readonly votes: GatewayVotes,
  ) {}

  async read(address: string, delegatedTo: string): Promise<DelegatorRecord> {
    try {
      const { answers, cursor } = await this.db.transaction(
        'REPEATABLE READ',
        (db) => readIndexedSignals(db, address),
      );
      const tip = await verifySignalSnapshot(this.chain, cursor, answers);
      const periods = delegationPeriods(
        (await readDelegationCertificates(this.chain, address)).filter(
          (c) => BigInt(c.slot) <= BigInt(tip.slot),
        ),
      );
      const current = periods[0];
      if (
        !current ||
        current.end !== null ||
        canonicalDrep(current.drep) !== delegatedTo
      )
        throw new Error(
          'Current delegation does not match the history snapshot',
        );
      const order = chainOrder(this.chain);
      const answered = await this.gateway.byIds(
        answers.map((answer) => answer.action),
      );
      const results = new Map(
        await mapBounded(answers, async (answer) => {
          const action = answered.get(answer.action);
          if (!action)
            throw new Error('Answer is ahead of the history snapshot');
          const vote = await readPeriodVote(
            this.votes,
            action,
            order,
            periods,
            tip.slot,
          );
          return [
            answer.action,
            { vote, open: actionStatus(action, tip.epoch) === 'voting' },
          ] as const;
        }),
      );
      const summaries = new Map<string, RecordPeriod>(
        periods.map((p) => [
          p.id,
          {
            id: p.id,
            drep: canonicalDrep(p.drep),
            name: null,
            fromEpoch: p.fromEpoch,
            toEpoch: p.toEpoch,
            counts: { matched: 0, different: 0, didNotVote: 0, waiting: 0 },
          },
        ]),
      );
      const actions = [];
      for (const answer of answers) {
        const { vote, open } = results.get(answer.action);
        const period =
          vote?.period ??
          (
            await periodOf(order, periods, {
              slot: answer.slot,
              tx_index: answer.tx_index,
            })
          )?.id;
        if (!period) continue;
        const status: RecordStatus = vote
          ? vote.vote === answer.choice
            ? 'matched'
            : 'different'
          : open
            ? 'waiting'
            : 'didNotVote';
        summaries.get(period).counts[status]++;
        actions.push({
          action: answer.action,
          period,
          answer: answer.choice,
          vote: vote?.vote ?? null,
          status,
          rationale: vote?.rationale ?? null,
        });
      }
      const periodSummaries = [...summaries.values()];
      const aliases = periodSummaries.flatMap(({ drep }) => [
        drep,
        DRep.from_bech32(drep).to_bech32(false),
      ]);
      const names: { drep_id: string; name: string | null }[] =
        await this.db.query(
          `SELECT DISTINCT ON (d.drep_id) d.drep_id, ${drepNameSql('d')} AS name
          FROM dreps d WHERE d.drep_id=ANY($1) ORDER BY d.drep_id,d.updated_at DESC`,
          [[...new Set(aliases)]],
        );
      const byDrep = new Map(
        names
          .filter((row) => row.name)
          .map((row) => [canonicalDrep(row.drep_id), row.name]),
      );
      for (const period of periodSummaries)
        period.name = byDrep.get(period.drep) ?? null;
      const facts = actions.length
        ? await actionFacts(
            this.gateway,
            actions.map(({ action }) => action),
            tip.epoch,
          )
        : new Map<string, ActionFacts>();
      return {
        credential: address,
        currentPeriod: current.id,
        periods: periodSummaries,
        actions: actions.map((action) => {
          const fact = facts.get(action.action);
          return {
            ...action,
            title: fact?.title ?? null,
            type: fact?.type ?? null,
            closesAt: fact?.closesAt ?? null,
          };
        }),
      };
    } catch (error) {
      this.logger.warn(
        `Delegator record unavailable: ${error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error'}`,
      );
      throw new ServiceUnavailableException('Delegator record unavailable', {
        cause: error,
      });
    }
  }
}
