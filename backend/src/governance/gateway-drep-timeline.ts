import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { resolveActionId } from './action-id';
import { gatewayFailureReason } from './gateway-failure';

/** A DRep's chain record is re-read after this; a failure is held for the shorter window. */
export const DREP_TIMELINE_HOLD_MS = 60_000;
export const DREP_TIMELINE_FAILURE_HOLD_MS = 5_000;
const PAGE = 100;
/** 5,000 certificates and votes; a longer record fails loudly instead of being cut. */
export const DREP_TIMELINE_MAX_PAGES = 50;
const MAX_HELD = 512;

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const decodes = (id: string) => {
  try {
    resolveActionId(id);
    return true;
  } catch {
    return false;
  }
};
const event = z
  .object({
    kind: z.enum(['registration', 'update', 'retirement', 'vote']),
    tx_hash: hash,
    epoch: z.number().int().nonnegative(),
    slot: z.number().int().nonnegative(),
    at: z.iso.datetime({ offset: true }),
    anchor_url: z.string().nullable(),
    anchor_hash: hash.nullable(),
    proposal_id: z
      .string()
      .regex(/^gov_action1[02-9ac-hj-np-z]+$/)
      .nullable(),
    vote: z.enum(['yes', 'no', 'abstain']).nullable(),
  })
  .refine((row) =>
    row.kind === 'vote'
      ? row.proposal_id !== null &&
        row.vote !== null &&
        decodes(row.proposal_id)
      : row.proposal_id === null && row.vote === null,
  );
const cursor = z
  .string()
  .regex(/^[A-Za-z0-9._~-]{1,1024}$/)
  .nullable();

export type GatewayDRepEvent = z.infer<typeof event>;
/** One DRep event with an identity that survives re-reads, repaging and rollback-free refetches. */
export interface ChainTimelineEvent extends GatewayDRepEvent {
  key: string;
}
export interface ChainTimelineRead {
  /** Chain order: slot, then certificates before votes, as the gateway lists them. */
  events: ChainTimelineEvent[];
  /** The oldest indexed tip any page was read at, so freshness is never overstated. */
  epoch: number;
  slot: number;
  updatedAt: string;
  /** The ledger has no such DRep; its chain record is empty, not unknown. */
  known: boolean;
}
type Held = {
  until: number;
  value: Promise<ChainTimelineRead>;
};

/** Restart from the first page: the gateway's cursor anchor left the indexed chain. */
const isRollback = (error: unknown) =>
  error instanceof GatewayGovernanceUnavailable && error.status === 409;
const isMissing = (error: unknown) =>
  error instanceof GatewayGovernanceUnavailable && error.status === 404;

/**
 * Stable keys from chain facts. The ledger holds at most one vote per voter and
 * action in a transaction, so a repeated vote key is a repeated row; repeated
 * certificate kinds in one transaction are numbered in chain order.
 */
export function chainEventKeys(
  events: GatewayDRepEvent[],
): ChainTimelineEvent[] {
  const seen = new Map<string, number>();
  return events.map((row) => {
    const base =
      row.kind === 'vote'
        ? `vote-${row.tx_hash}-${row.proposal_id}`
        : `${row.kind}-${row.tx_hash}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    if (n && row.kind === 'vote')
      throw new ServiceUnavailableException(
        'DRep chain timeline repeated an event.',
      );
    return { ...row, key: `chain-${base}${n ? `-${n}` : ''}` };
  });
}

/**
 * The gateway's `GET /api/v2/governance/dreps/{id}/timeline`: registrations,
 * updates, retirements and votes of one DRep, from our db-sync, read at
 * request time. Nothing is stored; a DRep's whole record is walked page by
 * page and held in memory for a minute. A failed or inconsistent walk is an
 * error, never an empty or shortened record.
 */
@Injectable()
export class GatewayDRepTimeline {
  private readonly held = new Map<string, Held>();

  constructor(private readonly chain: BlockfrostService) {}

  /** Concurrent readers share one walk, so no caller's abort can cancel another's read. */
  read(drepId: string): Promise<ChainTimelineRead> {
    const now = Date.now();
    const current = this.held.get(drepId);
    if (current && current.until > now) return current.value;
    const value = this.walk(drepId).then(
      (read) => {
        this.hold(drepId, now + DREP_TIMELINE_HOLD_MS, value);
        return read;
      },
      (error: unknown) => {
        this.hold(drepId, Date.now() + DREP_TIMELINE_FAILURE_HOLD_MS, value);
        throw error;
      },
    );
    this.hold(drepId, Number.POSITIVE_INFINITY, value);
    return value;
  }

  private hold(
    drepId: string,
    until: number,
    value: Promise<ChainTimelineRead>,
  ) {
    this.held.delete(drepId);
    this.held.set(drepId, { until, value });
    for (const key of this.held.keys()) {
      if (this.held.size <= MAX_HELD) break;
      this.held.delete(key);
    }
  }

  private async walk(
    drepId: string,
    restarted = false,
  ): Promise<ChainTimelineRead> {
    const rows: GatewayDRepEvent[] = [];
    const cursors = new Set<string>();
    let oldest: { epoch: number; slot: number; updatedAt: string } | null =
      null;
    let after: string | null = null;
    try {
      for (let page = 0; ; page++) {
        if (page === DREP_TIMELINE_MAX_PAGES)
          throw new Error('DRep timeline exceeds the read bound');
        const answer = await this.chain.readGatewayGovernance<unknown>(
          `dreps/${drepId}/timeline`,
          { limit: PAGE, ...(after ? { after } : {}) },
        );
        const data = z.array(event).max(PAGE).parse(answer.data);
        const next = cursor.parse(answer.next_cursor ?? null);
        rows.push(...data);
        if (!oldest || answer.slot < oldest.slot)
          oldest = {
            epoch: answer.epoch,
            slot: answer.slot,
            updatedAt: answer.updated_at,
          };
        if (next === null) break;
        if (data.length !== PAGE || cursors.has(next))
          throw new Error('DRep timeline cursor did not advance');
        cursors.add(next);
        after = next;
      }
    } catch (error) {
      if (isMissing(error) && after === null) return this.missing();
      if (isRollback(error) && !restarted) return this.walk(drepId, true);
      throw new ServiceUnavailableException(
        `DRep chain timeline is unavailable (${gatewayFailureReason(error)}).`,
      );
    }
    return { events: chainEventKeys(rows), ...oldest, known: true };
  }

  /** A ledger 404 is an empty record, stamped with the tip that said so. */
  private async missing(): Promise<ChainTimelineRead> {
    try {
      const tip = await this.chain.readGatewayGovernance<unknown>('tip');
      return {
        events: [],
        epoch: tip.epoch,
        slot: tip.slot,
        updatedAt: tip.updated_at,
        known: false,
      };
    } catch (error) {
      throw new ServiceUnavailableException(
        `DRep chain timeline is unavailable (${gatewayFailureReason(error)}).`,
      );
    }
  }
}
