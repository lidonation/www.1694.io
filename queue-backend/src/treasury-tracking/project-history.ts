import { readProjectNote, type ProjectNote } from './project-note';
import {
  addTo,
  type Amounts,
  type MilestoneRow,
  type MilestoneState,
  type MovementKind,
  type ProjectRow,
  type StoredOutput,
  type TrackedInstance,
  type TreasuryTransaction,
} from './treasury-ledger.types';
import { readVendorDatum, type Payout } from './vendor-datum';

interface Milestone extends Payout {
  label: string | null;
  /** Set once it has left the datum. */
  closed: 'paid' | 'cancelled' | 'replaced' | null;
  changedTx: string;
}

interface Project {
  fundingOutput: string;
  note: ProjectNote | null;
  /** A milestone's position is its place here, counted from 1. It never changes. */
  milestones: Milestone[];
}

interface OpenOutput {
  /** Null when the money belongs to no project. */
  project: Project | null;
  /** The milestones still in this output's datum, in datum order. */
  milestones: Milestone[];
  amounts: Amounts;
}

/** What one transaction did to one project, before it is explained to the outside. */
export interface ProjectChange {
  kind: MovementKind;
  fundingOutput: string | null;
  /** For a pause or resume, the milestones it is about. Null when an event has no amount. */
  amounts: Amounts | null;
}

export interface InstanceFlow {
  /** Outputs minus inputs over both contracts, less what came from the reward account. */
  change: Amounts;
  /** Taken from the reward account of its treasury contract. */
  withdrawn: bigint;
  /** Held in the spent vendor outputs that belong to no project. */
  deposits: Amounts;
  projects: ProjectChange[];
}

export interface ProjectHistory {
  projects: ProjectRow[];
  milestones: MilestoneRow[];
  flows: Map<string, InstanceFlow>;
}

// The search for a set of milestones that explains a payout gives up beyond this many sums.
const MAX_SUMS = 10_000;

export const amountsOf = (output: StoredOutput): Amounts =>
  new Map(
    Object.entries(output.amounts).map(([asset, value]) => [
      asset,
      BigInt(value),
    ]),
  );
const addAll = (total: Amounts, more: Amounts, sign = 1n) => {
  for (const [asset, amount] of more) addTo(total, asset, sign * amount);
  return total;
};
const sum = (items: readonly { amounts: Amounts }[]): Amounts =>
  items.reduce<Amounts>(
    (total, { amounts }) => addAll(total, amounts),
    new Map(),
  );

/** Outputs minus inputs over both contracts of an instance. */
export function changeOf(
  { treasuryScriptHash, vendorScriptHash }: TrackedInstance,
  tx: TreasuryTransaction,
): Amounts {
  const change: Amounts = new Map();
  for (const [side, sign] of [
    [tx.outputs, 1n],
    [tx.inputs, -1n],
  ] as const)
    for (const output of side)
      if (
        output.script &&
        (output.script === treasuryScriptHash ||
          output.script === vendorScriptHash)
      )
        addAll(change, amountsOf(output), sign);
  return change;
}

const positive = (amounts: Amounts): Amounts =>
  new Map([...amounts].filter(([, amount]) => amount > 0n));
/** What milestones are worth together; null for payouts of nothing, so that the event itself is kept. */
const amountOf = (milestones: readonly Milestone[]): Amounts | null => {
  const amounts = positive(sum(milestones));
  return amounts.size ? amounts : null;
};
const keyOf = (amounts: Amounts) =>
  [...amounts]
    .filter(([, amount]) => amount)
    .map(([asset, amount]) => `${asset}:${amount}`)
    .sort()
    .join();

/** Whether the contract let the vendor take it: active, and its date before the validity range. */
const matured = (milestone: Milestone, tx: TreasuryTransaction) =>
  !milestone.paused &&
  tx.validFrom !== null &&
  milestone.claimFrom < tx.validFrom.getTime();

/** The milestones whose total is exactly `target`; none when no set of them is. */
function explaining(
  milestones: readonly Milestone[],
  target: Amounts,
): Milestone[] {
  const wanted = keyOf(target);
  if (!wanted) return [];
  const sums = new Map<string, Milestone[]>([['', []]]);
  for (const milestone of milestones)
    for (const [, set] of [...sums]) {
      const larger = [...set, milestone];
      const total = sum(larger);
      if (
        [...total].some(([asset, amount]) => amount > (target.get(asset) ?? 0n))
      )
        continue;
      const key = keyOf(total);
      if (key === wanted) return larger;
      if (!sums.has(key) && sums.size < MAX_SUMS) sums.set(key, larger);
    }
  return [];
}

/** Follows every project of one instance through its transactions, oldest first (#864, "Projects and milestones"). */
export function followProjects(
  instance: TrackedInstance,
  transactions: readonly TreasuryTransaction[],
): ProjectHistory {
  const { vendorScriptHash: vendor } = instance;
  const projects: Project[] = [];
  const open = new Map<string, OpenOutput>();
  const flows = new Map<string, InstanceFlow>();

  for (const tx of transactions) {
    const withdrawn = BigInt(tx.withdrawn);
    const change = changeOf(instance, tx);
    addTo(change, 'lovelace', -withdrawn);

    const spent = tx.inputs
      .filter(({ script }) => vendor && script === vendor)
      .map(({ ref }) => {
        const output = open.get(ref);
        if (!output) throw new Error(`Unknown vendor output ${ref}`);
        open.delete(ref);
        return output;
      });
    const created = tx.outputs.filter(
      ({ script }) => vendor && script === vendor,
    );
    const owned = spent.filter(({ project }) => project);
    // The contract spends one project output at a time.
    if (owned.length > 1) throw new Error(`Two projects spent by ${tx.txHash}`);

    const changes: ProjectChange[] = [];
    if (owned.length) changes.push(...advance(tx, owned[0], created, change));
    else if (tx.actions.includes('fund')) changes.push(...start(tx, created));
    else for (const output of created) keep(output, null, []);
    if (tx.actions.some((a) => a === 'reorganize' || a === 'malformed'))
      changes.push({ kind: 'reorganized', fundingOutput: null, amounts: null });

    flows.set(tx.txHash, {
      change,
      withdrawn,
      deposits: sum(spent.filter(({ project }) => !project)),
      projects: changes,
    });
  }

  function keep(
    output: StoredOutput,
    project: Project | null,
    milestones: Milestone[],
  ) {
    const amounts = amountsOf(output);
    open.set(output.ref, { project, milestones, amounts });
  }

  function start(
    tx: TreasuryTransaction,
    outputs: readonly StoredOutput[],
  ): ProjectChange[] {
    // One note describes one project, so with two outputs nobody can say which.
    const note =
      outputs.length === 1
        ? readProjectNote(tx.note, instance.instanceId)
        : null;
    return outputs.flatMap((output) => {
      const payouts = readVendorDatum(output.datum);
      if (!payouts) {
        keep(output, null, []);
        return [];
      }
      const labels = labelsFor(note, payouts);
      const project: Project = {
        fundingOutput: output.ref,
        note,
        milestones: payouts.map((payout, i) => ({
          ...payout,
          label: labels[i],
          closed: null,
          changedTx: tx.txHash,
        })),
      };
      projects.push(project);
      keep(output, project, [...project.milestones]);
      return [
        {
          kind: 'funded' as const,
          fundingOutput: output.ref,
          amounts: sum(payouts),
        },
      ];
    });
  }

  function advance(
    tx: TreasuryTransaction,
    { project, milestones: before, amounts: value }: OpenOutput,
    outputs: readonly StoredOutput[],
    change: Amounts,
  ): ProjectChange[] {
    const { fundingOutput } = project;
    const did = (kind: MovementKind, amounts: Amounts | null = null) => ({
      kind,
      fundingOutput,
      amounts,
    });
    const claimable = before.filter((milestone) => matured(milestone, tx));
    const isWithdraw = tx.actions.includes('withdraw');
    // A payout that empties its output ends it. The contract checks no vendor
    // output beside it, so anyone could have made one.
    const ended = isWithdraw && keyOf(value) === keyOf(sum(claimable));
    if (ended) for (const output of outputs) keep(output, null, []);

    const lists = (ended ? [] : outputs).map((output) => ({
      output,
      payouts: readVendorDatum(output.datum) ?? [],
      milestones: [] as Milestone[],
    }));
    const left = new Set(before);
    const paused: Milestone[] = [];
    const resumed: Milestone[] = [];
    // An unchanged payout first, then one whose status alone changed.
    for (const sameStatus of [true, false])
      for (const { payouts, milestones } of lists)
        payouts.forEach((payout, i) => {
          if (milestones[i]) return;
          const match = [...left].find(
            (old) =>
              old.claimFrom === payout.claimFrom &&
              keyOf(old.amounts) === keyOf(payout.amounts) &&
              (!sameStatus || old.paused === payout.paused),
          );
          if (!match) return;
          left.delete(match);
          milestones[i] = match;
          if (match.paused === payout.paused) return;
          (payout.paused ? paused : resumed).push(match);
          match.paused = payout.paused;
          match.changedTx = tx.txHash;
        });

    const note = readProjectNote(tx.note, instance.instanceId);
    let added = 0;
    for (const { output, payouts, milestones } of lists) {
      // The note lists one output's payouts, so with two outputs it names neither.
      const labels = labelsFor(lists.length === 1 ? note : null, payouts);
      payouts.forEach((payout, i) => {
        if (milestones[i]) return;
        added++;
        milestones[i] = {
          ...payout,
          label: labels[i],
          closed: null,
          changedTx: tx.txHash,
        };
        project.milestones.push(milestones[i]);
      });
      keep(output, project, milestones);
    }

    const taken = claimable.filter((milestone) => left.has(milestone));
    const outflow = positive(
      new Map([...change].map(([asset, amount]) => [asset, -amount])),
    );
    const isModify = tx.actions.includes('modify');
    const paid = new Set(isWithdraw ? taken : []);
    if (isModify)
      for (const milestone of explaining(taken, outflow)) paid.add(milestone);
    const unpaid = added ? 'replaced' : 'cancelled';
    for (const milestone of left) {
      milestone.closed = paid.has(milestone) ? 'paid' : unpaid;
      milestone.changedTx = tx.txHash;
    }

    // What the milestone total lost beyond the payouts was cancelled; what it gained was funded.
    const total = addAll(
      addAll(
        sum(lists.flatMap(({ milestones }) => milestones)),
        sum(before),
        -1n,
      ),
      sum([...paid]),
    );
    const lost = positive(
      new Map([...total].map(([k, amount]) => [k, -amount])),
    );
    const changes = [
      did('paid', sum([...paid])),
      did('cancelled', lost),
      did('funded', positive(total)),
    ].filter(({ amounts }) => amounts.size);
    if (isWithdraw && !paid.size) changes.push(did('evidence'));
    if (isModify) changes.push(did('changed'));
    if (paused.length) changes.push(did('paused', amountOf(paused)));
    if (resumed.length) changes.push(did('resumed', amountOf(resumed)));
    return changes;
  }

  return {
    projects: projects.map(({ fundingOutput, note }) => ({
      funding_output: fundingOutput,
      project_id: note?.projectId ?? null,
      title: note?.title ?? null,
      vendor_name: note?.vendorName ?? null,
      is_test: note?.isTest ?? false,
    })),
    milestones: projects.flatMap(({ fundingOutput, milestones }) =>
      milestones.flatMap((milestone, i) =>
        (milestone.amounts.size
          ? [...milestone.amounts]
          : [['lovelace', 0n] as const]
        ).map(([asset, amount]) => ({
          funding_output: fundingOutput,
          position: i + 1,
          asset,
          amount: amount.toString(),
          label: milestone.label,
          claim_from: timestamp(milestone.claimFrom),
          state: stateOf(milestone),
          changed_tx: milestone.changedTx,
        })),
      ),
    ),
    flows,
  };
}

/** PostgreSQL takes the sign that ISO puts before a year over 9999 for a time zone. */
const timestamp = (time: number) =>
  new Date(time).toISOString().replace(/^\+0*/, '');

const stateOf = ({ closed, paused }: Milestone): MilestoneState =>
  closed ?? (paused ? 'paused' : 'scheduled');

/** Labels go to payouts by place, and only when the note lists exactly as many. */
const labelsFor = (note: ProjectNote | null, payouts: readonly Payout[]) =>
  note?.milestoneLabels.length === payouts.length
    ? note.milestoneLabels
    : payouts.map(() => null);
