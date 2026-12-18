export type FreezeBallot = {
  id: string;
  status: string;
  end: string | null;
  proposalCount: number;
};
export type FinalVoterPass = {
  ballotId: string;
  startedAt: string;
  proposalIds: string[];
};
export type CertificationRow = {
  id: string;
  snapshot: string | null;
  version: number | null;
  at: string | null;
};
export type LegacyResultRow = {
  id: string;
  /** A linked, uncertified result that Ekklesia reports with `source: final`. */
  final: boolean;
  updatedAt: string | null;
};

/**
 * Legacy ballots whose final results may be frozen without certification metadata.
 * Approved for the Intersect 2025 budget ballot only (#722); no other ballot qualifies.
 */
export const LEGACY_FINAL_BALLOTS: ReadonlySet<string> = new Set([
  '680d1b63565577986442d123',
]);

function completePass(
  ballot: FreezeBallot,
  pass: FinalVoterPass | undefined,
  ids: string[],
) {
  return (
    !!ballot.end &&
    !!pass &&
    pass.ballotId === ballot.id &&
    Date.parse(pass.startedAt) > Date.parse(ballot.end) &&
    JSON.stringify([...pass.proposalIds].sort()) ===
      JSON.stringify([...ids].sort())
  );
}

export function certification(
  ballot: FreezeBallot,
  pass: FinalVoterPass | undefined,
  rows: CertificationRow[],
) {
  if (
    ballot.status !== 'closed' ||
    !ballot.proposalCount ||
    rows.length !== ballot.proposalCount
  )
    return null;
  const certified = rows.filter(({ at }) => at !== null);
  if (
    new Set(
      certified.map(({ snapshot, version }) =>
        JSON.stringify([snapshot, version]),
      ),
    ).size > 1
  ) {
    throw new Error('Mixed Ekklesia certification snapshots or versions');
  }
  if (
    certified.length !== rows.length ||
    !certified[0].snapshot ||
    !certified[0].version
  )
    return null;
  if (
    !completePass(
      ballot,
      pass,
      rows.map(({ id }) => id),
    )
  )
    return null;
  return {
    basis: 'certified' as const,
    snapshot: certified[0].snapshot,
    version: certified[0].version,
    at: certified
      .map(({ at }) => new Date(at).toISOString())
      .sort()
      .at(-1),
  };
}

/**
 * The approved legacy exception: every proposal has a final, uncertified result and the
 * final voter pass is complete. Keeps Ekklesia's own provenance; no certification date,
 * snapshot or version is invented.
 */
export function legacyFinal(
  ballot: FreezeBallot,
  pass: FinalVoterPass | undefined,
  rows: LegacyResultRow[],
) {
  if (
    !LEGACY_FINAL_BALLOTS.has(ballot.id) ||
    ballot.status !== 'closed' ||
    !ballot.proposalCount ||
    rows.length !== ballot.proposalCount ||
    rows.some(({ final }) => !final) ||
    !completePass(
      ballot,
      pass,
      rows.map(({ id }) => id),
    )
  )
    return null;
  const updated = rows
    .map(({ updatedAt }) => updatedAt && Date.parse(updatedAt))
    .filter((value): value is number => Number.isFinite(value));
  return {
    basis: 'legacy-final' as const,
    source: 'final' as const,
    resultsUpdatedAt: updated.length
      ? new Date(Math.max(...updated)).toISOString()
      : null,
  };
}

// RFC 8785 sorts keys by UTF-16 code units, even for integer-looking keys.
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export function normalizePowers(value: unknown, key = ''): unknown {
  if (Array.isArray(value)) return value.map((item) => normalizePowers(item));
  if (value === null || value === undefined) return value;
  if (
    key === 'votingPower' &&
    (typeof value === 'string' || typeof value === 'number') &&
    /^\d+$/.test(String(value))
  )
    return BigInt(value).toString();
  if (typeof value !== 'object') return value;
  const powerMap = key === 'votingPowerByGroup' || key === 'totalVotingPower';
  return Object.fromEntries(
    Object.entries(value).map(([field, item]) => [
      field,
      normalizePowers(item, powerMap ? 'votingPower' : field),
    ]),
  );
}
