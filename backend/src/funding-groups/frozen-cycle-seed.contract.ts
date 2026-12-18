import { createHash } from 'node:crypto';
import { z } from 'zod';

export const cycleSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const id = z.string().min(1);
const timestamp = z.iso.datetime();
const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const certification = z.discriminatedUnion('basis', [
  z.strictObject({
    basis: z.literal('certified'),
    at: timestamp,
    snapshot: id,
    version: z.number().int().positive(),
    fingerprint: sha256,
    powers: z.enum(['captured', 'powers_missing', 'historical']),
  }),
  z.strictObject({
    basis: z.literal('legacy-final'),
    source: z.literal('final'),
    resultsUpdatedAt: timestamp.nullable(),
    fingerprint: sha256,
    powers: z.literal('historical'),
  }),
]);

export const frozenCycleSeed = z.strictObject({
  format: z.literal(1),
  group: z.string().regex(cycleSlug),
  cycle: z.string().regex(cycleSlug),
  ballot: id,
  certification,
  submittedNotImported: z.number().int().nonnegative(),
  source: z.strictObject({
    module_vote_slug: id.nullable(),
    module_vote_id: id.nullable(),
    ballot_voting: z.strictObject({
      status: z.literal('closed'),
      start: timestamp.nullable(),
      end: timestamp,
      proposalCount: z.number().int().positive(),
    }),
    frozen_at: timestamp,
    last_success_at: timestamp.nullable(),
  }),
  proposals: z.array(
    z.strictObject({
      module_proposal_id: id.nullable(),
      ballot_proposal_id: id.nullable(),
      payload: z.json(),
      content_hash: z.string().nullable(),
      withdrawn: z.boolean(),
      upstream_updated_at: timestamp.nullable(),
      read_at: timestamp,
    }),
  ),
  results: z.array(
    z.strictObject({
      ballot_proposal_id: id,
      options: z.json(),
      participation: z.json(),
      certified_snapshot_id: id.nullable(),
      certified_version: z.number().int().nonnegative().nullable(),
      certified_at: timestamp.nullable(),
      read_at: timestamp,
    }),
  ),
  votes: z.array(
    z.strictObject({
      drep_id: id,
      proposal_id: id,
      vote: z.json(),
      voting_power: z
        .string()
        .regex(/^(0|[1-9]\d*)$/)
        .nullable(),
      read_at: timestamp,
    }),
  ),
});
export type FrozenCycleSeed = z.infer<typeof frozenCycleSeed>;

// v1 mirrors the #721 queue fingerprint. Keep this wire format stable for migrations,
// including UTF-16 key ordering and power normalization, even if a future freeze evolves.
function canonicalJson(value: unknown): string {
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

export function freezeFingerprint(seed: FrozenCycleSeed): string {
  const { group, cycle, ballot, proposals, results, votes } = seed;
  return createHash('sha256')
    .update(
      canonicalJson(
        normalizePowers({
          group,
          cycle,
          ballot,
          proposals: proposals.map(
            ({ read_at: _readAt, upstream_updated_at: _updatedAt, ...row }) =>
              row,
          ),
          results: results.map(({ read_at: _readAt, ...row }) => row),
          votes: votes.map(({ read_at: _readAt, ...row }) => row),
        }),
      ),
    )
    .digest('hex');
}

/** Canonical keys at every level, with one line per record for review. */
export function renderFrozenCycleSeed(seed: FrozenCycleSeed): string {
  const fields = Object.keys(seed).sort() as (keyof FrozenCycleSeed)[];
  return `{\n${fields
    .map((key) => {
      const value = seed[key];
      const rendered =
        Array.isArray(value) && value.length
          ? `[\n${value.map((row) => `    ${canonicalJson(row)}`).join(',\n')}\n  ]`
          : canonicalJson(value);
      return `  ${JSON.stringify(key)}: ${rendered}`;
    })
    .join(',\n')}\n}\n`;
}

export function frozenCycleFileName(seed: FrozenCycleSeed): string {
  const date =
    seed.certification.basis === 'certified'
      ? seed.certification.at
      : (seed.certification.resultsUpdatedAt ?? seed.source.ballot_voting.end);
  return `upstream-${seed.group}-${seed.cycle}-${date.slice(0, 10)}.json`;
}

export function frozenCycleMeasurement(seed: FrozenCycleSeed) {
  return {
    availability: 'measured' as const,
    value: seed.submittedNotImported,
    source: {
      name: 'Ekklesia ballot',
      url: `https://intersect.ekklesia.vote/ballots/${encodeURIComponent(seed.ballot)}`,
      readAt: (seed.source.last_success_at ?? seed.source.frozen_at).slice(
        0,
        10,
      ),
    },
    note: 'Upstream proposals skipped by the frozen proposal-list projection.',
  };
}
