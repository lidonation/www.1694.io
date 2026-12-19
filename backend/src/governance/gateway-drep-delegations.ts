import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../blockfrost/gateway-governance';
import { gatewayFailureReason } from './gateway-failure';

/** A DRep's delegation history is re-read after this; a failure is held for the shorter window. */
export const DREP_DELEGATIONS_HOLD_MS = 60_000;
export const DREP_DELEGATIONS_FAILURE_HOLD_MS = 5_000;
const PAGE = 100;
/** 5,000 movements; an older remainder is reported as not shown, never as absent. */
export const DREP_DELEGATIONS_MAX_PAGES = 50;
const MAX_HELD = 512;

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const drepRef = z
  .string()
  .regex(/^drep(?:_script)?1[02-9ac-hj-np-z]+$|^drep_always_[a-z_]+$/)
  .nullable();
const event = z.object({
  direction: z.enum(['in', 'out']),
  stake_address: z.string().regex(/^stake(?:_test)?1[02-9ac-hj-np-z]+$/),
  previous_drep: drepRef.optional().default(null),
  next_drep: drepRef.optional().default(null),
  tx_hash: hash,
  slot: z.number().int().nonnegative(),
  epoch: z.number().int().nonnegative(),
  block_time: z.iso.datetime({ offset: true }),
  /** Delegated lovelace at that point; null when the gateway cannot read it. Never current stake. */
  amount: z
    .string()
    .regex(/^(0|[1-9]\d*)$/)
    .nullable(),
});
const cursor = z
  .string()
  .regex(/^[A-Za-z0-9._~-]{1,1024}$/)
  .nullable();
const throughSlot = z.number().int().nonnegative();

export type GatewayDelegationEvent = z.infer<typeof event>;
export interface DelegationRead {
  /** Newest first, as the gateway pages them, with every event at or before `throughSlot`. */
  events: (GatewayDelegationEvent & { key: string })[];
  /** The verified checkpoint: nothing after this slot is attributed. */
  throughSlot: number;
  /** Indexed tip of the oldest page read. */
  slot: number;
  epoch: number;
  /** The walk stopped at the read bound; history older than the last event is not shown. */
  truncated: boolean;
}
type Held = { until: number; value: Promise<DelegationRead> };

const isRollback = (error: unknown) =>
  error instanceof GatewayGovernanceUnavailable && error.status === 409;

/** Stable keys from chain facts; a repeated movement in one transaction is numbered. */
export function delegationEventKeys(
  events: GatewayDelegationEvent[],
): DelegationRead['events'] {
  const seen = new Map<string, number>();
  return events.map((row) => {
    const base = `${row.direction}-${row.tx_hash}-${row.stake_address}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return { ...row, key: `chain-delegation-${base}${n ? `-${n}` : ''}` };
  });
}

/**
 * The gateway's `GET /api/v2/governance/dreps/{id}/delegations`: vote
 * delegations arriving at and leaving one DRep, verified through the
 * `survey_vote_delegation` checkpoint (`delegation_through_slot`). Read at
 * request time and held for a minute; a failed walk is an error, never an
 * empty history.
 */
@Injectable()
export class GatewayDRepDelegations {
  private readonly held = new Map<string, Held>();

  constructor(private readonly chain: BlockfrostService) {}

  read(drepId: string): Promise<DelegationRead> {
    const now = Date.now();
    const current = this.held.get(drepId);
    if (current && current.until > now) return current.value;
    const value = this.walk(drepId).then(
      (read) => {
        this.hold(drepId, now + DREP_DELEGATIONS_HOLD_MS, value);
        return read;
      },
      (error: unknown) => {
        this.hold(drepId, Date.now() + DREP_DELEGATIONS_FAILURE_HOLD_MS, value);
        throw error;
      },
    );
    this.hold(drepId, Number.POSITIVE_INFINITY, value);
    return value;
  }

  private hold(drepId: string, until: number, value: Promise<DelegationRead>) {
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
  ): Promise<DelegationRead> {
    const rows: GatewayDelegationEvent[] = [];
    const cursors = new Set<string>();
    let oldest: { epoch: number; slot: number } | null = null;
    let through: number | null = null;
    let after: string | null = null;
    let truncated = false;
    try {
      for (let page = 0; ; page++) {
        if (page === DREP_DELEGATIONS_MAX_PAGES) {
          truncated = true;
          break;
        }
        const answer = await this.chain.readGatewayGovernance<unknown>(
          `dreps/${drepId}/delegations`,
          { limit: PAGE, ...(after ? { after } : {}) },
        );
        const data = z.array(event).max(PAGE).parse(answer.data);
        const next = cursor.parse(answer.next_cursor ?? null);
        const cutoff = throughSlot.parse(
          (answer as { delegation_through_slot?: unknown })
            .delegation_through_slot,
        );
        // Pages read at different tips report the lowest checkpoint any of them proved.
        through = through === null ? cutoff : Math.min(through, cutoff);
        rows.push(...data);
        if (!oldest || answer.slot < oldest.slot)
          oldest = { epoch: answer.epoch, slot: answer.slot };
        if (next === null) break;
        if (data.length !== PAGE || cursors.has(next))
          throw new Error('DRep delegation cursor did not advance');
        cursors.add(next);
        after = next;
      }
    } catch (error) {
      if (isRollback(error) && !restarted) return this.walk(drepId, true);
      throw new ServiceUnavailableException(
        `DRep delegation history is unavailable (${gatewayFailureReason(error)}).`,
      );
    }
    if (oldest === null || through === null)
      throw new ServiceUnavailableException(
        'DRep delegation history is unavailable (empty walk).',
      );
    const cut = through;
    return {
      events: delegationEventKeys(rows.filter((row) => row.slot <= cut)),
      throughSlot: cut,
      ...oldest,
      truncated,
    };
  }
}
