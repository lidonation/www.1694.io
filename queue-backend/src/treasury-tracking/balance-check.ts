import {
  addTo,
  type Amounts,
  type InstanceLedger,
  type MovementKind,
  type TreasuryTransaction,
} from './treasury-ledger.types';

const RECEIVED: MovementKind[] = ['withdrawal', 'other_in', 'moved_in'];
const LEFT: MovementKind[] = [
  'paid',
  'sent_out',
  'moved_out',
  'deposit_out',
  'returned',
];
const MAX_LISTED = 5;

/**
 * Why an instance does not balance, or null when it does (#864, "Balance check").
 * `held` is what the chain says both contracts hold, never our own total.
 */
export function balanceProblem(
  { movements, milestones }: InstanceLedger,
  transactions: readonly TreasuryTransaction[],
  held: Amounts,
): string | null {
  const problems: string[] = [];
  const recorded: Amounts = new Map();
  // Funded, less what was paid, cancelled or is still to be paid.
  const open = new Map<string, Amounts>();
  const openFor = (project: string) => {
    const amounts = open.get(project) ?? new Map<string, bigint>();
    open.set(project, amounts);
    return amounts;
  };
  const disbursed = new Set(
    transactions
      .filter(({ actions }) => actions.includes('disburse'))
      .map(({ txHash }) => txHash),
  );
  const unexplained = new Set<string>();

  for (const { tx_hash, kind, asset, amount, funding_output } of movements) {
    if (asset === null) continue;
    const moved = BigInt(amount);
    if (RECEIVED.includes(kind)) addTo(recorded, asset, moved);
    if (LEFT.includes(kind)) addTo(recorded, asset, -moved);
    if (kind === 'funded') addTo(openFor(funding_output), asset, moved);
    if (kind === 'paid' || kind === 'cancelled')
      addTo(openFor(funding_output), asset, -moved);
    // Only a treasury Disburse can send money anywhere but to a vendor or the Cardano treasury.
    if (
      (kind === 'sent_out' || kind === 'moved_out') &&
      !disbursed.has(tx_hash)
    )
      unexplained.add(tx_hash);
  }
  for (const { funding_output, asset, amount, state } of milestones)
    if (state === 'scheduled' || state === 'paused')
      addTo(openFor(funding_output), asset, -BigInt(amount));

  for (const asset of new Set([...recorded.keys(), ...held.keys()])) {
    const ours = recorded.get(asset) ?? 0n;
    const theirs = held.get(asset) ?? 0n;
    if (ours !== theirs)
      problems.push(
        `our records leave ${ours} ${asset}, but the chain holds ${theirs}`,
      );
  }
  for (const [project, amounts] of open)
    for (const [asset, amount] of amounts)
      if (amount)
        problems.push(
          `project ${project} is off by ${amount} ${asset} from what was set aside for it`,
        );
  for (const txHash of unexplained)
    problems.push(`money left in ${txHash} without a Disburse`);

  if (!problems.length) return null;
  const more = problems.length - MAX_LISTED;
  return (
    problems.slice(0, MAX_LISTED).join('; ') +
    (more > 0 ? `; and ${more} more` : '')
  );
}
