import { Injectable } from '@nestjs/common';
import { OgRenderEnqueuer } from './og-render.enqueuer';
import { VOTER_OG_THROTTLE_MS } from './queue';

export const VOTER_OG = 'voter';
/** Sent by the OG worker when it reads a voter to render it. */
export const OG_RENDER_HEADER = 'x-og-render';
/** Delegations remembered per replica; the oldest is forgotten first. */
export const VOTER_OG_SEEN_LIMIT = 10_000;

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
 * stake address delegates to. The stake figure refreshes on the
 * queue's epoch sweep.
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
 * queues a render held a minute. The queue collapses repeats across replicas,
 * and a render whose image did not change is skipped by its content hash.
 */
@Injectable()
export class VoterOgWatch {
  private readonly seen = new Map<string, string>();

  constructor(private readonly enqueuer: OgRenderEnqueuer) {}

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
}
