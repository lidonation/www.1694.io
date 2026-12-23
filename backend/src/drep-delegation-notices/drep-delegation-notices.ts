import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import type { GovernanceIdentity } from '../auth/governance-session.contract';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { GatewayActions, mapBounded } from '../governance/gateway-actions';
import {
  GatewayDRepDelegations,
  type DelegationEvent,
} from '../governance/gateway-drep-delegations';
import { gatewayFailureReason } from '../governance/gateway-failure';
import { NOTIFICATION_LOCK } from '../notifications/shared/notification-lock';
import { NOTIFICATION_CHANNELS } from '../notifications/notification-preferences';
import type { DelegationTally } from '../notifications/voting-center-notice.contract';
import { VotingCenterNotices } from '../notifications/voting-center-notices';
import { RuntimeConfigService } from '../runtime-config/runtime-config.service';

/** Delegation movements are batched per DRep over this interval. */
export const DREP_DELEGATION_NOTICE_INTERVAL_MS = 15 * 60_000;

type Drep = GovernanceIdentity & { role: 'drep' };
type Cursor = { through_slot: string; through_epoch: number };

const validDrep = (credential: string) => {
  try {
    DRep.from_bech32(credential).free();
    return true;
  } catch {
    return false;
  }
};

/** A null amount anywhere makes the total unknown; it never counts as zero. */
export function tally(events: DelegationEvent[]): DelegationTally {
  let total: bigint | null = 0n;
  for (const event of events)
    total =
      total === null || event.lovelace === null
        ? null
        : total + BigInt(event.lovelace);
  return {
    count: events.length,
    lovelace: total === null ? null : total.toString(),
  };
}

/**
 * Tells a signed-in DRep when delegators arrive or leave, one batched notice per
 * DRep per run, from the gateway's per-DRep delegation history (the same route
 * the Timeline lists). Only a cursor per DRep is stored: the delegation
 * checkpoint the last batch reached. A first run starts the cursor at the
 * current checkpoint, nothing past the checkpoint is sent, a failed read holds
 * the cursor for the next run, and the cursor moves in the same transaction as
 * the notice, so a retry never sends a batch twice.
 */
@Injectable()
export class DRepDelegationNotices {
  private readonly logger = new Logger(DRepDelegationNotices.name);
  private readonly delegations: GatewayDRepDelegations;
  private running = false;

  constructor(
    private readonly db: DataSource,
    chain: BlockfrostService,
    private readonly gateway: GatewayActions,
    private readonly notices: VotingCenterNotices,
    @Inject(RuntimeConfigService)
    private readonly runtimeConfig: Pick<RuntimeConfigService, 'isEnabled'>,
  ) {
    this.delegations = new GatewayDRepDelegations(chain);
  }

  @Interval(DREP_DELEGATION_NOTICE_INTERVAL_MS)
  async tick() {
    if (this.running || !this.runtimeConfig.isEnabled('adder-notifications'))
      return;
    this.running = true;
    try {
      await this.produce(new Date());
    } catch (error) {
      this.logger.warn(
        `DRep delegation notices skipped (${gatewayFailureReason(error)})`,
      );
    } finally {
      this.running = false;
    }
  }

  async produce(now: Date) {
    const [{ epoch }, dreps] = await Promise.all([
      this.gateway.point(),
      this.recipients(),
    ]);
    await mapBounded(dreps, (drep) =>
      this.advance(drep, epoch, now).catch((error: unknown) => {
        // The cursor stays where it was; the next run reads the same movements again.
        this.logger.warn(
          `DRep delegation notice held for ${drep.credential} (${gatewayFailureReason(error)})`,
        );
      }),
    );
  }

  private async advance(drep: Drep, epoch: number, now: Date) {
    const id = drep.credential;
    const [cursor] = await this.db.query<Cursor[]>(
      'SELECT through_slot, through_epoch FROM notification_drep_delegation_cursor WHERE drep_id = $1',
      [id],
    );
    if (!cursor) {
      // No backfill: the first run starts at the checkpoint the gateway proves now.
      const read = await this.delegations.fresh(id, epoch, epoch);
      await this.db.query(
        `INSERT INTO notification_drep_delegation_cursor (drep_id, through_slot, through_epoch)
        VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [id, read.throughSlot, read.throughEpoch],
      );
      return;
    }
    const after = Number(cursor.through_slot);
    const read = await this.delegations.fresh(
      id,
      cursor.through_epoch,
      Math.max(cursor.through_epoch, epoch),
    );
    if (read.throughSlot <= after) return;
    // A cut walk can never be read whole later either (the range only grows),
    // so holding the cursor would stall this DRep for good. Skip the batch.
    if (read.truncated)
      this.logger.warn(
        `DRep delegation notice skipped for ${id}: more movements than one batch reads`,
      );
    const events = read.truncated
      ? []
      : read.events.filter((event) => event.slot > after);
    await this.db.transaction(async (db) => {
      await db.query(NOTIFICATION_LOCK);
      const claimed: unknown[] = await db.query(
        `UPDATE notification_drep_delegation_cursor
        SET through_slot = $3, through_epoch = $4, updated_at = now()
        WHERE drep_id = $1 AND through_slot = $2 RETURNING drep_id`,
        [id, after, read.throughSlot, read.throughEpoch],
      );
      if (!claimed.length || !events.length) return;
      const epochs = events.map((event) => event.epoch);
      await this.notices.accept(
        {
          kind: 'DelegationChanged',
          drep,
          afterSlot: after,
          throughSlot: read.throughSlot,
          fromEpoch: Math.min(...epochs),
          toEpoch: Math.max(...epochs),
          joined: tally(events.filter((e) => e.direction === 'arrived')),
          left: tally(events.filter((e) => e.direction === 'left')),
          at: now,
          epoch: Math.max(...epochs),
        },
        db,
      );
    });
  }

  /** Signed-in DReps that left the event on for at least one channel. */
  private async recipients(): Promise<Drep[]> {
    // A DRep is skipped only when every channel is switched off.
    const rows: { role: string; credential: string }[] = await this.db.query(
      `SELECT r.role, r.credential FROM notification_recipient r
      WHERE r.role = 'drep' AND (
        SELECT count(*) FROM notification_preference p
        WHERE p.recipient = r.recipient AND p.event = 'drep-delegation' AND NOT p.enabled
      ) < $1
      ORDER BY r.recipient`,
      [NOTIFICATION_CHANNELS.length],
    );
    return rows.filter(
      (r): r is Drep => r.role === 'drep' && validDrep(r.credential),
    );
  }
}
