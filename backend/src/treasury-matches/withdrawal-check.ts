type Stored = { pot: string; epoch: number; paid: string };
type Gateway = { epoch: number; legacyTreasuryRewards: string };

/**
 * The epochs in which the stored treasury withdrawals and the gateway disagree. An epoch that only
 * one of them has is a difference too. If they differ, the gateway is right (#922).
 */
export function withdrawalDifferences(
  stored: readonly Stored[],
  gateway: readonly Gateway[],
) {
  const paid = new Map<number, bigint>();
  for (const { pot, epoch, paid: amount } of stored)
    if (pot === 'treasury')
      paid.set(epoch, (paid.get(epoch) ?? 0n) + BigInt(amount));
  const read = new Map(
    gateway.map((row) => [row.epoch, BigInt(row.legacyTreasuryRewards)]),
  );
  return [...new Set([...paid.keys(), ...read.keys()])]
    .sort((a, b) => a - b)
    .filter((epoch) => (paid.get(epoch) ?? 0n) !== (read.get(epoch) ?? 0n))
    .map((epoch) => ({
      epoch,
      stored: String(paid.get(epoch) ?? 0n),
      gateway: read.has(epoch) ? String(read.get(epoch)) : null,
    }));
}
