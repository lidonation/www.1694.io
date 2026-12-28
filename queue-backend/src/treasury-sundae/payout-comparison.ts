import type { SundaeInstance } from './sundae-reading';

/** What one side says a project was paid in one asset. */
export interface Payout {
  instanceId: string;
  projectId: string;
  /** Null for a project that was paid nothing yet. */
  asset: string | null;
  amount: string;
}

export interface PayoutComparison {
  differences: PayoutDifference[];
  /** Projects that cannot be judged yet. What was known about them still stands. */
  waiting: { instanceId: string; projectId: string }[];
}

export interface PayoutDifference {
  instanceId: string;
  projectId: string;
  asset: string;
  /** Null when the chain, or Sundae, has no such project. */
  chain: bigint | null;
  sundae: bigint | null;
  reviewNote: string | null;
}

/**
 * Differences a person has explained. Each names its exact gap, so the same project
 * alerts again when the figures drift further apart.
 */
const REVIEWED: readonly {
  instanceId: string;
  projectId: string;
  asset: string;
  gap: bigint;
  note: string;
}[] = [
  {
    instanceId: '9e65e4ed7d6fd86fc4827d2b45da6d2c601fb920e8bfd794b8ecc619',
    projectId: 'EX-000-02',
    asset: 'lovelace',
    gap: 10_000_000n,
    note: 'A test deposit of 10 ada that was taken back out. The chain shows no project for it (docs/specs/864-treasury-tracking.md, "Test cases").',
  },
];

const keyOf = (instanceId: string, projectId: string) =>
  JSON.stringify([instanceId, projectId]);

/**
 * Compares by project and asset. Transactions are not compared: Sundae credits several
 * payouts of an older project to its last one. Payouts after `until` are left out,
 * because one side may not have seen the newest block yet. A project that Sundae shows a
 * payout for after `until` waits as a whole: its older payouts may carry that date too.
 */
export function comparePayouts(
  chain: readonly Payout[],
  sundae: readonly SundaeInstance[],
  until: Date,
): PayoutComparison {
  const ours = new Map<string, Map<string, bigint>>();
  for (const { instanceId, projectId, asset, amount } of chain) {
    const key = keyOf(instanceId, projectId);
    const project = ours.get(key) ?? new Map<string, bigint>();
    ours.set(key, project);
    if (asset) project.set(asset, BigInt(amount));
  }
  const theirs = new Map<string, Map<string, bigint>>();
  const waiting: PayoutComparison['waiting'] = [];
  for (const { instanceId, projects } of sundae)
    for (const { projectId, milestones } of projects) {
      if (milestones.some(({ paid }) => paid && paid.at > until)) {
        waiting.push({ instanceId, projectId });
        ours.delete(keyOf(instanceId, projectId));
        continue;
      }
      const project = new Map<string, bigint>();
      theirs.set(keyOf(instanceId, projectId), project);
      for (const { paid } of milestones)
        for (const { asset, quantity } of paid?.value ?? [])
          project.set(asset, (project.get(asset) ?? 0n) + quantity);
    }
  const differences: PayoutDifference[] = [];
  for (const key of new Set([...ours.keys(), ...theirs.keys()])) {
    const [instanceId, projectId] = JSON.parse(key) as [string, string];
    const own = ours.get(key);
    const other = theirs.get(key);
    for (const asset of new Set([
      ...(own?.keys() ?? []),
      ...(other?.keys() ?? []),
    ])) {
      const chainPaid = own ? (own.get(asset) ?? 0n) : null;
      const sundaePaid = other ? (other.get(asset) ?? 0n) : null;
      const gap = (sundaePaid ?? 0n) - (chainPaid ?? 0n);
      if (!gap) continue;
      const reviewed = REVIEWED.find(
        (r) =>
          r.instanceId === instanceId &&
          r.projectId === projectId &&
          r.asset === asset &&
          r.gap === gap,
      );
      differences.push({
        instanceId,
        projectId,
        asset,
        chain: chainPaid,
        sundae: sundaePaid,
        reviewNote: reviewed?.note ?? null,
      });
    }
  }
  return { differences, waiting };
}
