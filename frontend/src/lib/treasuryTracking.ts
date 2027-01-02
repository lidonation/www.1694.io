import { z } from 'zod';

const count = z.string().regex(/^\d+$/);
const instant = z.iso.datetime({ offset: true });

const trackedMilestone = z.object({
  // The project's own label, which two of its milestones can share.
  id: z.string(),
  position: z.number().int().positive(),
  asset: z.string(),
  amount: z.string().regex(/^\d+(?:\.\d+)?$/),
  state: z.enum(['paid', 'scheduled', 'paused', 'cancelled', 'replaced']),
  claimFrom: instant,
  changedAt: instant,
  txHash: z.string().regex(/^[0-9a-f]{64}$/),
});
const words = z.string().nullable();
/** What Sundae publishes about the milestones of one project (#875). */
const projectEvidence = z.object({
  readAt: instant,
  // A milestone that Sundae does not list has no entry.
  milestones: z.array(
    z.object({
      position: z.number().int().positive(),
      description: words,
      acceptanceCriteria: words,
      evidenceRequired: z.boolean(),
      pauseReason: words,
      pauseResolution: words,
      resumeReason: words,
      submissions: z.array(
        z.object({
          date: instant,
          description: words,
          files: z.array(z.object({ label: words, url: words })),
        }),
      ),
      approvals: z.array(
        z.object({
          decision: z.enum(['Approved', 'Rejected']),
          reason: words,
          signerKeyHash: z.string().regex(/^[0-9a-f]{56}$/),
          date: instant,
        }),
      ),
    }),
  ),
});
/** What the chain adds to one contract entry of a proposal or an action. */
export const trackedProjectFields = {
  /** The treasury contract. Two of them can use the same project ID. */
  instance: z.string().optional(),
  sharedWith: z.array(z.string()).optional().catch(undefined),
  // A list that cannot be read is left out; the totals beside it still stand.
  milestones: z.array(trackedMilestone).optional().catch(undefined),
  /** Null, or left out when it cannot be read, says that Sundae could not be read. */
  evidence: projectEvidence.nullish().catch(undefined),
};

const reading = z.object({
  state: z.enum(['current', 'stale', 'unbalanced', 'not-read', 'off']),
  readAt: instant.nullable(),
  block: z.number().int().nonnegative().nullable(),
});
export const contractFlows = [
  'received',
  'otherIn',
  'movedIn',
  'paid',
  'sentOut',
  'movedOut',
  'depositOut',
  'returned',
  'held',
] as const;
const contractAsset = z.object({
  unit: z.string(),
  ticker: z.string(),
  decimals: z.number().int().min(0).max(30),
  ...(Object.fromEntries(contractFlows.map((flow) => [flow, count])) as Record<
    (typeof contractFlows)[number],
    typeof count
  >),
});
const wholeContract = z.object({
  instanceId: z.string(),
  label: z.string().nullable(),
  reading,
  assets: z.array(contractAsset).nullable(),
  uncollected: count.nullable(),
});
/** A contract with where to look it up: Sundae's page for the few it lists, else its address. */
export const linkedContract = wholeContract.extend({
  address: z
    .string()
    .regex(/^addr1[a-z0-9]+$/)
    .nullable(),
  budgetUrl: z.url({ protocol: /^https$/ }).nullable(),
});
/** GET /funding-groups/:group/contracts (#872). */
export const groupContractsSchema = z.object({
  group: z.string(),
  reading: reading.nullable(),
  contracts: z.array(
    linkedContract.extend({ name: z.string().nullable(), cycle: z.string() }),
  ),
  total: z.array(contractAsset.extend({ movedWithin: count })).nullable(),
});
/** What the figures of an action rest on (#864, "Page states"). */
const basis = z.enum([
  'project',
  'contract',
  'wallet',
  'unmatched',
  'unknown-contract',
  'not-enacted',
]);
/** Absent on a record with no action, and from an older API. */
export const trackingFields = {
  basis: basis.optional().catch(undefined),
  reading: reading.nullish().catch(undefined),
  wholeContracts: z.array(wholeContract).optional().catch(undefined),
};

export type TrackedMilestone = z.infer<typeof trackedMilestone>;
export type ProjectEvidence = z.infer<typeof projectEvidence>;
export type MilestoneText = ProjectEvidence['milestones'][number];
export type TreasuryReading = z.infer<typeof reading>;
export type WholeContract = z.infer<typeof wholeContract>;
export type LinkedContract = z.infer<typeof linkedContract>;
export type ContractAsset = z.infer<typeof contractAsset>;
export type GroupContracts = z.infer<typeof groupContractsSchema>;
export interface Tracking {
  mode: 'ada' | 'milestones' | 'unavailable';
  basis?: z.infer<typeof basis>;
  reading?: TreasuryReading | null;
}

export function readingProblem(reading: TreasuryReading | null | undefined) {
  const state = reading?.state;
  return state === 'off' || state === 'not-read' || state === 'unbalanced'
    ? state
    : null;
}
/** Why there are no project figures to show; null while there are. */
export function trackingProblem({ mode, basis, reading }: Tracking) {
  if (!basis) return null;
  // Each whole contract gives its own reading.
  if (basis === 'contract') return basis;
  const unread = readingProblem(reading);
  if (unread) return unread;
  if (basis !== 'project') return basis;
  return mode === 'unavailable' ? 'project-not-found' : null;
}
export type TrackingProblem = NonNullable<ReturnType<typeof trackingProblem>>;

export type MilestoneRow = Omit<TrackedMilestone, 'asset' | 'amount'> & {
  /** One milestone can pay in two assets; ada beside another is only the minimum its output needs. */
  amounts: Pick<TrackedMilestone, 'asset' | 'amount'>[];
  /** Its label is on another milestone of the same project too. */
  repeated: boolean;
};
export function milestoneRows(
  milestones: readonly TrackedMilestone[],
): MilestoneRow[] {
  const rows = new Map<number, MilestoneRow>();
  for (const { asset, amount, ...milestone } of milestones) {
    const row = rows.get(milestone.position);
    if (!row)
      rows.set(milestone.position, {
        ...milestone,
        amounts: [{ asset, amount }],
        repeated: false,
      });
    else if (asset === 'ADA') row.amounts.push({ asset, amount });
    else row.amounts.unshift({ asset, amount });
  }
  const labels = new Map<string, number>();
  for (const { id } of rows.values()) labels.set(id, (labels.get(id) ?? 0) + 1);
  return [...rows.values()]
    .map((row) => ({ ...row, repeated: labels.get(row.id)! > 1 }))
    .sort((a, b) => a.position - b.position);
}

/** Each project that a withdrawal paid, with what its contract says about it. */
export const matchedProjects = <
  Contract extends { id: string; instance?: string },
>(
  matches: readonly {
    instanceId?: string | null;
    projectId?: string | null;
  }[],
  contracts: readonly Contract[],
) =>
  matches.map(({ instanceId, projectId }) => ({
    key: `${instanceId}/${projectId}`,
    projectId,
    contract: contracts.find(
      ({ id, instance }) =>
        id === projectId && (!instance || instance === instanceId),
    ),
  }));

/** Above this many milestones on one page, each project's list starts closed. */
const OPEN_MILESTONES = 25;
export const milestonesStartOpen = (
  contracts: readonly { milestones?: readonly TrackedMilestone[] }[],
) =>
  contracts.reduce(
    (sum, { milestones = [] }) =>
      sum + new Set(milestones.map(({ position }) => position)).size,
    0,
  ) <= OPEN_MILESTONES;

/** A scheduled milestone can be claimed once its date has passed; the chain has no state for it. */
export const milestoneState = (
  { state, claimFrom }: Pick<TrackedMilestone, 'state' | 'claimFrom'>,
  now: number,
) =>
  state === 'scheduled' && Date.parse(claimFrom) <= now
    ? ('ready' as const)
    : state;
export type MilestoneState = ReturnType<typeof milestoneState>;

/** An amount in an asset's smallest unit as an exact decimal. */
export function unitAmount(amount: string, decimals: number): string {
  if (!decimals) return amount;
  const digits = amount.padStart(decimals + 1, '0');
  const fraction = digits.slice(-decimals).replace(/0+$/, '');
  return digits.slice(0, -decimals) + (fraction && `.${fraction}`);
}
