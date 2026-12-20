import { Logger } from '@nestjs/common';
import { bech32 } from 'bech32';
import { committeeHotKey, type RoleKey } from 'src/auth/role-credential';
import type { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { inBatches } from 'src/common/in-batches';
import {
  validateCommitteeSnapshot,
  type CommitteeEpochMemberInput,
  type CommitteeEpochSnapshot,
} from '../common/committee-epoch.types';
import type { SnapshotNetwork } from './snapshot-network';
import { hardcodedCommitteeSnapshot } from './committee-roster';

/** `data` of `GET /api/v2/governance/committee?epoch=` (infrastructure !452). */
export interface GatewayCommittee {
  epoch: number;
  no_confidence: boolean;
  quorum: { numerator: string; denominator: string } | null;
  proposal_id: string | null;
  members: Array<{
    cold_id: string;
    cold_has_script: boolean;
    status: 'authorized' | 'resigned' | 'expired' | 'not_authorized';
    expiration_epoch: number;
    hot_id: string | null;
    hot_has_script: boolean | null;
  }>;
}

export const COMMITTEE_GATEWAY_SOURCE = 'gateway-dbsync:committee';
const INT4_MAX = 2147483647n;
const logger = new Logger('CommitteeGateway');

/**
 * Every spelling a stored committee vote can carry for one hot credential:
 * CIP-129 (`cc_hot1` with header byte), CIP-5 (`cc_hot1` / `cc_hot_script1`
 * over the bare hash) and hex. proposal_votes keeps the provider's spelling.
 */
export function hotCredentialAliases(cip129: string): string[] {
  const decoded = bech32.decode(cip129, 128);
  const bytes = Buffer.from(bech32.fromWords(decoded.words));
  if (
    decoded.prefix !== 'cc_hot' ||
    bytes.length !== 29 ||
    ![0x02, 0x03].includes(bytes[0])
  )
    throw new Error('Gateway hot credential is not CIP-129');
  const script = bytes[0] === 0x03;
  const hash = bytes.subarray(1);
  return [
    cip129,
    bech32.encode(
      script ? 'cc_hot_script' : 'cc_hot',
      bech32.toWords(hash),
      128,
    ),
    hash.toString('hex'),
  ];
}

function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** The ledger's unit interval as the smallest int pair, or a refusal. */
function threshold(q: GatewayCommittee['quorum']): [number, number] {
  if (!q || !/^\d+$/.test(q.numerator) || !/^\d+$/.test(q.denominator))
    throw new Error('Committee quorum is missing or malformed');
  let n = BigInt(q.numerator);
  let d = BigInt(q.denominator);
  if (d === 0n || n > d) throw new Error('Committee quorum is out of range');
  const g = gcd(n, d) || 1n;
  n /= g;
  d /= g;
  if (d > INT4_MAX) throw new Error('Committee quorum is too precise');
  return [Number(n), Number(d)];
}

/**
 * One epoch of gateway committee state in the shape the tally already uses.
 * `aliases` holds, per cold credential, identifiers from the epochs the
 * action's committee votes were cast in, so a rotated hot key still resolves
 * to its member. Throws rather than return a partial or ambiguous committee.
 */
export function committeeSnapshotFromGateway(
  committee: GatewayCommittee,
  network: SnapshotNetwork,
  epoch: number,
  aliases: ReadonlyMap<string, ReadonlySet<string>>,
): CommitteeEpochSnapshot {
  if (committee?.epoch !== epoch || !Array.isArray(committee.members))
    throw new Error('Gateway committee answered another epoch');
  const base = {
    network,
    epochNo: epoch,
    source: COMMITTEE_GATEWAY_SOURCE,
    complete: true,
  };
  if (committee.no_confidence) {
    if (committee.quorum !== null || committee.members.length)
      throw new Error('No-confidence committee carries members or quorum');
    return {
      ...base,
      expectedMemberCount: 0,
      confidence: 'no_confidence',
      thresholdNumerator: null,
      thresholdDenominator: null,
      members: [],
    };
  }
  const [thresholdNumerator, thresholdDenominator] = threshold(
    committee.quorum,
  );
  const members: CommitteeEpochMemberInput[] = committee.members.map((m) => ({
    coldCredential: m.cold_id,
    hotCredential: m.hot_id,
    voterAliases: [
      ...new Set([
        ...(aliases.get(m.cold_id) ?? []),
        ...(m.hot_id ? hotCredentialAliases(m.hot_id) : []),
      ]),
    ].sort(),
    expirationEpoch: m.expiration_epoch,
    resigned: m.status === 'resigned',
  }));
  return {
    ...base,
    expectedMemberCount: members.length,
    confidence: 'normal',
    thresholdNumerator,
    thresholdDenominator,
    members,
  };
}

const MAX_CACHED_EPOCHS = 512;
const OPEN_EPOCH_MS = 60_000;
const NETWORK_MS = 10 * 60_000;
/** A failed read is retried after this, so an outage costs one timeout per window, not per request. */
export const FAILED_READ_MS = 15_000;
type Entry<T> = { until: number; value: Promise<T> };
/** `current` is false only for an open epoch read at a stale tip. */
type CommitteeRead = { committee: GatewayCommittee; current: boolean } | null;
const caches = new WeakMap<
  BlockfrostService,
  {
    network?: Entry<string | null>;
    epochs: Map<number, Entry<CommitteeRead>>;
  }
>();
function cacheFor(chain: BlockfrostService) {
  let cache = caches.get(chain);
  if (!cache) {
    cache = { epochs: new Map() };
    caches.set(chain, cache);
  }
  return cache;
}
export function resetCommitteeGatewayCache(chain: BlockfrostService): void {
  caches.delete(chain);
}

function gatewayNetwork(chain: BlockfrostService): Promise<string | null> {
  const cache = cacheFor(chain);
  if (cache.network && Date.now() < cache.network.until)
    return cache.network.value;
  const entry: Entry<string | null> = {
    until: Infinity,
    value: chain
      .readGatewayGovernance<{ network?: unknown }>('tip')
      .then((tip) =>
        typeof tip.data.network === 'string' ? tip.data.network : null,
      )
      .catch((error: unknown) => {
        logger.warn(
          `Gateway tip unavailable; committee inputs left unavailable: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
        return null;
      }),
  };
  cache.network = entry;
  void entry.value.then((network) => {
    entry.until = Date.now() + (network === null ? FAILED_READ_MS : NETWORK_MS);
  });
  return entry.value;
}

/**
 * Closed epochs never change and stay cached; the tip epoch is re-read after a
 * minute and a failed read after FAILED_READ_MS.
 */
function committeeAt(
  chain: BlockfrostService,
  epoch: number,
): Promise<CommitteeRead> {
  const { epochs } = cacheFor(chain);
  const hit = epochs.get(epoch);
  if (hit && Date.now() < hit.until) return hit.value;
  const entry: Entry<CommitteeRead> = {
    until: Infinity,
    value: chain
      .readGatewayGovernance<GatewayCommittee>('committee', { epoch })
      .then((answer) => {
        const closed = epoch < answer.epoch;
        entry.until = closed ? Infinity : Date.now() + OPEN_EPOCH_MS;
        // A tip past the epoch has seen all of it, however far behind the chain it is.
        return {
          committee: answer.data,
          current: closed || answer.freshness === 'current',
        };
      })
      .catch((error: unknown) => {
        entry.until = Date.now() + FAILED_READ_MS;
        logger.warn(
          `Committee for epoch ${epoch} unavailable: ${error instanceof Error ? error.message : 'unknown error'}`,
        );
        return null;
      }),
  };
  // Re-inserting moves a refreshed epoch to the back and never evicts a neighbour for it.
  epochs.delete(epoch);
  if (epochs.size >= MAX_CACHED_EPOCHS) {
    const oldest = epochs.keys().next().value;
    if (oldest !== undefined) epochs.delete(oldest);
  }
  epochs.set(epoch, entry);
  return entry.value;
}

/**
 * The committee in force at `epoch`, or null when the gateway cannot answer.
 * It decides who may sign in and act for a seat, so an open epoch read at a
 * stale tip is unavailable: a resignation or hot-key rotation may be missing.
 */
export async function committeeInForce(
  chain: BlockfrostService,
  epoch: number,
): Promise<GatewayCommittee | null> {
  const read = await committeeAt(chain, epoch);
  return read?.current ? read.committee : null;
}

/** The seats a key-based hot credential is authorised for, whatever their status; script hot keys never sign in. */
export function seatsHeldBy(
  committee: GatewayCommittee,
  hot: RoleKey,
): GatewayCommittee['members'] {
  return committee.members.filter((member) => {
    const key = member.hot_id ? committeeHotKey(member.hot_id) : null;
    return key !== null && !key.script && key.hash === hot.hash;
  });
}

/**
 * Committee state for each evaluation epoch, read from the gateway. Members'
 * aliases come from the committees at the epochs the committee votes were
 * cast in (bounded by the actions' voting windows). An epoch the gateway
 * cannot answer, or answers inconsistently, is left out: the tally then shows
 * committee inputs as unavailable, exactly as for missing stored state. So is
 * an evaluation epoch whose aliases would miss an unanswered vote epoch, since
 * a vote cast with a since-rotated key would silently stop resolving.
 */
export async function loadGatewayCommittees(
  chain: BlockfrostService,
  network: SnapshotNetwork,
  evaluationEpochs: number[],
  committeeVotes: Array<{ vote_epoch: number | null }>,
): Promise<Map<number, CommitteeEpochSnapshot>> {
  const result = new Map<number, CommitteeEpochSnapshot>();
  if (!evaluationEpochs.length) return result;
  const served = await gatewayNetwork(chain);
  if (served !== network) {
    if (served !== null)
      logger.warn(
        `Gateway serves ${served}; committee reads expect ${network}`,
      );
    return withHardcodedRoster(result, network, evaluationEpochs);
  }
  const voteEpochs = [
    ...new Set(
      committeeVotes
        .map((v) => v.vote_epoch)
        .filter((e): e is number => Number.isSafeInteger(e) && e >= 0),
    ),
  ];
  const wanted = [...new Set([...evaluationEpochs, ...voteEpochs])];
  const committees = new Map<number, GatewayCommittee | null>();
  await inBatches(wanted, 6, async (e) => {
    committees.set(e, (await committeeAt(chain, e))?.committee ?? null);
  });
  for (const epoch of evaluationEpochs) {
    const committee = committees.get(epoch);
    if (!committee) continue;
    const unanswered = voteEpochs.find(
      (voteEpoch) => voteEpoch <= epoch && !committees.get(voteEpoch),
    );
    if (unanswered !== undefined) {
      logger.warn(
        `Committee for epoch ${epoch} left unavailable: vote epoch ${unanswered} is unanswered`,
      );
      continue;
    }
    try {
      const aliases = new Map<string, Set<string>>();
      for (const voteEpoch of voteEpochs) {
        if (voteEpoch > epoch) continue;
        for (const m of committees.get(voteEpoch)?.members ?? []) {
          if (!m.hot_id) continue;
          const set = aliases.get(m.cold_id) ?? new Set<string>();
          hotCredentialAliases(m.hot_id).forEach((a) => set.add(a));
          aliases.set(m.cold_id, set);
        }
      }
      result.set(
        epoch,
        validateCommitteeSnapshot(
          committeeSnapshotFromGateway(committee, network, epoch, aliases),
          network,
        ),
      );
    } catch (error) {
      logger.warn(
        `Committee for epoch ${epoch} refused: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }
  return withHardcodedRoster(result, network, evaluationEpochs);
}

/** Epochs the gateway left unanswered fall back to the hardcoded roster. */
function withHardcodedRoster(
  result: Map<number, CommitteeEpochSnapshot>,
  network: SnapshotNetwork,
  epochs: number[],
): Map<number, CommitteeEpochSnapshot> {
  for (const epoch of epochs) {
    if (result.has(epoch)) continue;
    const roster = hardcodedCommitteeSnapshot(network, epoch);
    if (roster) result.set(epoch, validateCommitteeSnapshot(roster, network));
  }
  return result;
}
