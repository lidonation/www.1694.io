/** Complete historical ledger state; only an approved internal producer may enqueue it. */
export interface CommitteeEpochSnapshot {
  network: 'preview' | 'mainnet';
  epochNo: number;
  source: string;
  complete: boolean;
  expectedMemberCount: number;
  confidence: 'normal' | 'no_confidence';
  thresholdNumerator: number | null;
  thresholdDenominator: number | null;
  members: CommitteeEpochMemberInput[];
}
export interface CommitteeEpochMemberInput {
  coldCredential: string;
  hotCredential: string | null;
  /** Exact stored vote identifiers, including earlier hot keys, for this member. */
  voterAliases: string[];
  expirationEpoch: number;
  resigned: boolean;
}

/** Reject partial pages and ambiguous identity sets before publishing or consuming state. */
export function validateCommitteeSnapshot(
  value: unknown,
  network: string | undefined,
): CommitteeEpochSnapshot {
  const fail = (): never => {
    throw new Error('Incomplete or invalid committee epoch snapshot');
  };
  if (!value || typeof value !== 'object') return fail();
  const s = value as CommitteeEpochSnapshot;
  const epoch = (n: unknown) =>
    typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 2147483647;
  const id = (v: unknown) =>
    typeof v === 'string' &&
    v.trim().length > 0 &&
    v.length <= 500 &&
    v === v.trim();
  if (
    !['preview', 'mainnet'].includes(network ?? '') ||
    s.network !== network ||
    !epoch(s.epochNo) ||
    !id(s.source) ||
    s.complete !== true ||
    !epoch(s.expectedMemberCount) ||
    !Array.isArray(s.members) ||
    s.members.length !== s.expectedMemberCount ||
    !['normal', 'no_confidence'].includes(s.confidence)
  )
    return fail();
  const noThreshold =
    s.thresholdNumerator === null && s.thresholdDenominator === null;
  if (
    !(noThreshold && s.confidence === 'no_confidence') &&
    !(
      epoch(s.thresholdNumerator) &&
      epoch(s.thresholdDenominator) &&
      s.thresholdDenominator > 0 &&
      s.thresholdNumerator <= s.thresholdDenominator
    )
  )
    return fail();
  const identities = new Set<string>();
  for (const m of s.members) {
    if (
      !m ||
      !id(m.coldCredential) ||
      !epoch(m.expirationEpoch) ||
      typeof m.resigned !== 'boolean' ||
      !Array.isArray(m.voterAliases) ||
      !m.voterAliases.every(id) ||
      new Set(m.voterAliases).size !== m.voterAliases.length ||
      (m.hotCredential !== null &&
        (!id(m.hotCredential) || !m.voterAliases.includes(m.hotCredential)))
    )
      return fail();
    const keys = new Set([m.coldCredential, ...m.voterAliases]);
    for (const key of keys) {
      if (identities.has(key)) return fail();
      identities.add(key);
    }
  }
  return s;
}
