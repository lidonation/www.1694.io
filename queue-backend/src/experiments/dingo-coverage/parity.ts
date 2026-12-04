import { SEMANTICS } from './contract';
import type { ParityResult, StakeObservation } from './contract';

const BLOCK_HASH = /^[a-f0-9]{64}$/;
const LOVELACE = /^(0|[1-9][0-9]*)$/;
// A zone-less timestamp is read in the host's timezone, which would make the
// freshness verdict depend on where the comparison runs.
const INSTANT =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;

/** Epoch milliseconds for an ISO 8601 instant with an explicit zone, else NaN. */
export function parseInstant(value: string): number {
  return INSTANT.test(value) ? Date.parse(value) : NaN;
}

/** Equality of supplied evidence only; cannot authenticate a source or its completeness. */
export function compareStake(
  candidate: unknown,
  reference: unknown,
  nowMs: number,
  maxAgeMs: number,
): ParityResult {
  if (!Number.isFinite(nowMs) || !Number.isFinite(maxAgeMs) || maxAgeMs < 0)
    return unverified('invalid freshness policy');
  if (!isObservation(candidate) || !isObservation(reference))
    return unverified('invalid or incomplete evidence envelope');
  for (const { capturedAt } of [candidate, reference]) {
    const age = nowMs - parseInstant(capturedAt);
    if (age < 0 || age > maxAgeMs) return unverified('stale or future capture');
  }
  if (
    candidate.source.trim().toLowerCase() ===
    reference.source.trim().toLowerCase()
  )
    return unverified('independent source required');
  if (
    candidate.blockHash !== reference.blockHash ||
    candidate.slot !== reference.slot ||
    candidate.epoch !== reference.epoch ||
    candidate.semantics !== reference.semantics
  )
    return unverified('chain point, epoch or semantics differ');
  const keys = Object.keys(candidate.members).sort();
  const referenceKeys = Object.keys(reference.members).sort();
  if (
    !keys.length ||
    keys.length !== referenceKeys.length ||
    keys.some((key, i) => key !== referenceKeys[i])
  )
    return unverified('membership differs or is empty');
  let total = 0n;
  for (const key of keys) {
    const amount = candidate.members[key];
    const expected = reference.members[key];
    if (
      typeof amount !== 'string' ||
      typeof expected !== 'string' ||
      !LOVELACE.test(amount) ||
      !LOVELACE.test(expected)
    )
      return unverified('missing or noncanonical lovelace');
    if (amount !== expected) return unverified(`stake mismatch: ${key}`);
    total += BigInt(amount);
  }
  return {
    status: 'verified',
    reason: 'equal supplied observations',
    totalLovelace: total.toString(),
  };
}

function unverified(reason: string): ParityResult {
  return { status: 'unverified', reason, totalLovelace: null };
}

function isObservation(value: unknown): value is StakeObservation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  const { members } = item;
  return (
    item.network === 'preview' &&
    item.complete === true &&
    [item.source, item.version, item.evidence].every(
      (text) => typeof text === 'string' && text.trim() !== '',
    ) &&
    typeof item.blockHash === 'string' &&
    BLOCK_HASH.test(item.blockHash) &&
    [item.slot, item.epoch].every(
      (n) => Number.isSafeInteger(n) && (n as number) >= 0,
    ) &&
    SEMANTICS.some((semantics) => semantics === item.semantics) &&
    typeof item.capturedAt === 'string' &&
    Number.isFinite(parseInstant(item.capturedAt)) &&
    !!members &&
    typeof members === 'object' &&
    !Array.isArray(members)
  );
}
