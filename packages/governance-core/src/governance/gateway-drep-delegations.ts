import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import { BlockfrostService } from '../../blockfrost/blockfrost.service';
import { GatewayGovernanceUnavailable } from '../../action-surveys/shared/gateway-governance';
import { gatewayFailureReason } from '../../action-surveys/shared/gateway-failure';

/** A DRep's delegation history is re-read after this; a failure is held for the shorter window. */
export const DREP_DELEGATIONS_HOLD_MS = 60_000;
export const DREP_DELEGATIONS_FAILURE_HOLD_MS = 5_000;
const PAGE = 100;
/** 5,000 movements; an older remainder is reported as not shown, never as absent. */
export const DREP_DELEGATIONS_MAX_PAGES = 50;
/** The route answers at most this many epochs per request (`from_epoch`..`to_epoch` inclusive). */
export const DREP_DELEGATIONS_WINDOW_EPOCHS = 100;
const MAX_HELD = 512;

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const count = z.number().int().nonnegative();
const target = z
  .string()
  .regex(/^drep(?:_script)?1[02-9ac-hj-np-z]+$|^drep_always_[a-z_]+$/)
  .nullable();
const event = z
  .object({
    direction: z.enum(['arrived', 'left']),
    cause: z.enum(['delegation', 'deregistration']),
    stake_address: z.string().regex(/^stake(?:_test)?1[02-9ac-hj-np-z]+$/),
    previous_target: target,
    new_target: target,
    /** Stake in the snapshot opening the event's epoch; null when unknown. Never current stake. */
    lovelace: z
      .string()
      .regex(/^(0|[1-9]\d*)$/)
      .nullable(),
    tx_hash: hash,
    cert_index: count,
    epoch: count,
    slot: count,
    at: z.iso.datetime({ offset: true }),
  })
  .refine((row) => row.cause === 'delegation' || row.new_target === null);
const cursor = z
  .string()
  .regex(/^[A-Za-z0-9._~-]{1,1024}$/)
  .nullable();
const coverage = z.object({
  through_slot: count,
  through_epoch: count,
  from_epoch: count,
  to_epoch: count,
  covered_to_epoch: z.number().int(),
  complete: z.boolean(),
});

export type GatewayDelegationEvent = z.infer<typeof event>;
export type DelegationEvent = GatewayDelegationEvent & { key: string };
export interface DelegationRead {
  /** Newest first, as the gateway pages them, with every event at or before `throughSlot`. */
  events: DelegationEvent[];
  /** The verified checkpoint: nothing after this slot is attributed. */
  throughSlot: number;
  /** The epoch holding `throughSlot`. */
  throughEpoch: number;
  /** Indexed tip of the oldest page read. */
  slot: number;
  epoch: number;
  /** The walk stopped at the read bound; history older than the last event is not shown. */
  truncated: boolean;
}
type Held = { until: number; value: Promise<DelegationRead> };

const isRollback = (error: unknown) =>
  error instanceof GatewayGovernanceUnavailable && error.status === 409;

/** Stable keys from chain facts: one certificate moves one credential once. */
export function delegationEventKeys(
  events: GatewayDelegationEvent[],
): DelegationEvent[] {
  const seen = new Map<string, number>();
  return events.map((row) => {
    const base = `${row.direction}-${row.tx_hash}-${row.cert_index}-${row.stake_address}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return { ...row, key: `chain-delegation-${base}${n ? `-${n}` : ''}` };
  });
}

/** Inclusive epoch windows the route accepts, newest first. */
export function delegationWindows(fromEpoch: number, toEpoch: number) {
  const windows: { from: number; to: number }[] = [];
  for (let to = toEpoch; to >= fromEpoch; to -= DREP_DELEGATIONS_WINDOW_EPOCHS)
    windows.push({
      from: Math.max(fromEpoch, to - DREP_DELEGATIONS_WINDOW_EPOCHS + 1),
      to,
    });
  return windows;
}

/**
 * The gateway's `GET /api/v2/governance/dreps/{id}/delegations`: vote
 * delegations arriving at and leaving one DRep in an epoch window, verified
 * through the `survey_vote_delegation` checkpoint (`delegation_through_slot`).
 * Windows longer than the route allows are read as consecutive windows. Read
 * at request time and held for a minute; a failed walk, including
 * `503 index_incomplete`, is an error, never an empty history.
 */
@Injectable()
export class GatewayDRepDelegations {
  private readonly held = new Map<string, Held>();

  constructor(private readonly chain: BlockfrostService) {}

  read(
    drepId: string,
    fromEpoch: number,
    toEpoch: number,
  ): Promise<DelegationRead> {
    const key = `${drepId}:${fromEpoch}:${toEpoch}`;
    const now = Date.now();
    const current = this.held.get(key);
    if (current && current.until > now) return current.value;
    const value = this.walk(drepId, fromEpoch, toEpoch).then(
      (read) => {
        this.hold(key, now + DREP_DELEGATIONS_HOLD_MS, value);
        return read;
      },
      (error: unknown) => {
        this.hold(key, Date.now() + DREP_DELEGATIONS_FAILURE_HOLD_MS, value);
        throw error;
      },
    );
    this.hold(key, Number.POSITIVE_INFINITY, value);
    return value;
  }

  /** An uncached read for producers that keep their own cursor. */
  fresh(drepId: string, fromEpoch: number, toEpoch: number) {
    return this.walk(drepId, fromEpoch, toEpoch);
  }

  /**
   * The epoch the verified history reaches into now, the same for every DRep: movements
   * of the epochs before it are complete. One row is asked for, of a target that always
   * exists.
   */
  async throughEpoch(epoch: number): Promise<number> {
    try {
      const answer = await this.chain.readGatewayGovernance<unknown>(
        'dreps/drep_always_abstain/delegations',
        { from_epoch: epoch, to_epoch: epoch, limit: 1 },
      );
      return coverage.parse(
        (answer as unknown as { coverage?: unknown }).coverage,
      ).through_epoch;
    } catch (error) {
      throw new ServiceUnavailableException(
        `DRep delegation history is unavailable (${gatewayFailureReason(error)}).`,
      );
    }
  }

  private hold(key: string, until: number, value: Promise<DelegationRead>) {
    this.held.delete(key);
    this.held.set(key, { until, value });
    for (const old of this.held.keys()) {
      if (this.held.size <= MAX_HELD) break;
      this.held.delete(old);
    }
  }

  private async walk(
    drepId: string,
    fromEpoch: number,
    toEpoch: number,
    restarted = false,
  ): Promise<DelegationRead> {
    if (fromEpoch > toEpoch)
      throw new ServiceUnavailableException(
        'DRep delegation history is unavailable (empty window).',
      );
    const rows: GatewayDelegationEvent[] = [];
    let oldest: { epoch: number; slot: number } | null = null;
    let through: { slot: number; epoch: number } | null = null;
    let truncated = false;
    let pages = 0;
    try {
      windows: for (const window of delegationWindows(fromEpoch, toEpoch)) {
        const cursors = new Set<string>();
        let after: string | null = null;
        for (;;) {
          if (pages === DREP_DELEGATIONS_MAX_PAGES) {
            truncated = true;
            break windows;
          }
          pages++;
          const answer = await this.chain.readGatewayGovernance<unknown>(
            `dreps/${drepId}/delegations`,
            {
              from_epoch: window.from,
              to_epoch: window.to,
              limit: PAGE,
              ...(after ? { after } : {}),
            },
          );
          const extra = answer as unknown as {
            delegation_through_slot?: unknown;
            coverage?: unknown;
          };
          const data = z.array(event).max(PAGE).parse(answer.data);
          const next = cursor.parse(answer.next_cursor ?? null);
          const cutoff = count.parse(extra.delegation_through_slot);
          const covered = coverage.parse(extra.coverage);
          // Windows read at different pins report the lowest checkpoint any of them proved.
          if (!through || cutoff < through.slot)
            through = { slot: cutoff, epoch: covered.through_epoch };
          rows.push(...data);
          if (!oldest || answer.slot < oldest.slot)
            oldest = { epoch: answer.epoch, slot: answer.slot };
          if (next === null) break;
          if (data.length !== PAGE || cursors.has(next))
            throw new Error('DRep delegation cursor did not advance');
          cursors.add(next);
          after = next;
        }
      }
    } catch (error) {
      if (isRollback(error) && !restarted)
        return this.walk(drepId, fromEpoch, toEpoch, true);
      throw new ServiceUnavailableException(
        `DRep delegation history is unavailable (${gatewayFailureReason(error)}).`,
      );
    }
    if (oldest === null || through === null)
      throw new ServiceUnavailableException(
        'DRep delegation history is unavailable (empty walk).',
      );
    const cut = through.slot;
    return {
      events: delegationEventKeys(rows.filter((row) => row.slot <= cut)),
      throughSlot: cut,
      throughEpoch: through.epoch,
      ...oldest,
      truncated,
    };
  }
}
