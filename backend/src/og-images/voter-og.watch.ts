import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { gatewayFailureReason } from 'src/governance/gateway-failure';
import { OgRenderEnqueuer } from './og-render.enqueuer';
import { VOTER_OG_THROTTLE_MS } from './queue';

export const VOTER_OG = 'voter';
/** Sent by the OG worker when it reads a voter to render it. */
export const OG_RENDER_HEADER = 'x-og-render';
/** How often the watch looks for a new epoch; the sweep itself runs once per epoch. */
export const VOTER_OG_SWEEP_CHECK_MS = 60 * 60_000;
/** Delegations remembered per replica; the oldest is forgotten first. */
export const VOTER_OG_SEEN_LIMIT = 10_000;
/** A runaway sweep stops here. */
const MAX_SWEEP_IDS = 50_000;

/** The slice of a served voter record the watch reads. */
export type ServedVoter = {
  stake_address?: string | null;
  current_delegation?: {
    kind: string;
    drep_id: string | null;
    source: string;
  } | null;
};

/** Only a stake address whose delegation was actually read has an image. */
const STAKE_ADDRESS = /^stake(_test)?1[02-9ac-hj-np-z]{40,120}$/;

/**
 * What the voter image (#799) shows that can change at any time: who the
 * stake address delegates to. The stake figure refreshes on the epoch sweep.
 */
export function voterOgFingerprint(voter: ServedVoter): string | null {
  const address = voter.stake_address;
  const delegation = voter.current_delegation;
  if (!address || !STAKE_ADDRESS.test(address) || !delegation) return null;
  if (!['blockfrost', 'local_snapshot'].includes(delegation.source))
    return null;
  return JSON.stringify([delegation.kind, delegation.drep_id]);
}

/**
 * Queues voter OG renders (#799). The voter endpoint reports each record it
 * serves: a voter this replica has not seen, or whose delegation moved,
 * queues a render held a minute. Once per epoch every voter with a stored
 * image is queued again, so the stake figure follows the chain. The queue
 * collapses repeats across replicas, and a render whose image did not change
 * is skipped by its content hash.
 */
@Injectable()
export class VoterOgWatch {
  private readonly logger = new Logger(VoterOgWatch.name);
  private readonly seen = new Map<string, string>();
  private sweptEpoch: number | null = null;
  private sweeping = false;

  constructor(
    private readonly gateway: BlockfrostService,
    private readonly enqueuer: OgRenderEnqueuer,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  /** Never throws and never delays the response it is called from. */
  served(voter: ServedVoter) {
    const print = voterOgFingerprint(voter);
    if (!print) return false;
    const address = voter.stake_address;
    const previous = this.seen.get(address);
    // Re-inserting moves the address to the newest end of the map.
    this.seen.delete(address);
    this.seen.set(address, print);
    if (this.seen.size > VOTER_OG_SEEN_LIMIT)
      this.seen.delete(this.seen.keys().next().value);
    if (previous === print) return false;
    void this.enqueuer
      .changed(VOTER_OG, address, VOTER_OG_THROTTLE_MS)
      .then((queued) => {
        // A render that never reached the queue is retried on the next serve.
        if (!queued && this.seen.get(address) === print)
          this.seen.delete(address);
      });
    return true;
  }

  /** Voters with a stored image, the only ones a shared link can show. */
  async storedIds(): Promise<string[]> {
    const rows: { object_id: string }[] = await this.db.query(
      `SELECT object_id FROM og_images WHERE object_type = $1
        ORDER BY object_id LIMIT $2`,
      [VOTER_OG, MAX_SWEEP_IDS],
    );
    return rows.map((row) => row.object_id);
  }

  @Interval(VOTER_OG_SWEEP_CHECK_MS)
  async sweep() {
    if (this.sweeping) return [];
    this.sweeping = true;
    try {
      const latest = (await this.gateway.getLatestEpoch()) as {
        epoch?: unknown;
      } | null;
      const epoch = latest?.epoch;
      if (typeof epoch !== 'number' || !Number.isInteger(epoch))
        throw new Error('latest epoch unreadable');
      if (epoch === this.sweptEpoch) return [];
      const ids = await this.storedIds();
      for (const id of ids)
        await this.enqueuer.changed(VOTER_OG, id, VOTER_OG_THROTTLE_MS);
      this.sweptEpoch = epoch;
      return ids;
    } catch (error) {
      // Retried on the next check; the stored images stay as they are.
      this.logger.warn(
        `Voter OG sweep skipped (${gatewayFailureReason(error)})`,
      );
      return [];
    } finally {
      this.sweeping = false;
    }
  }
}
