import type {
  TreasuryMatch,
  TreasuryWithdrawal,
} from '@/services/requests/treasuryMatches';
import { shortDate, type Writes } from './reviewCopy';

export const withdrawalTitle = (
  item: Pick<TreasuryWithdrawal, 'title' | 'id'>,
) => item.title?.trim() || item.id;
export const enactedOn = (item: TreasuryWithdrawal) =>
  item.enactedAt
    ? `${shortDate(item.enactedAt)}, epoch ${item.enactedEpoch}`
    : `Epoch ${item.enactedEpoch}`;
export const shortContract = (id: string) =>
  `${id.slice(0, 8)}…${id.slice(-6)}`;

type Target = Pick<TreasuryMatch, 'tracking' | 'instanceId' | 'projectId'>;
/** "CTW-26-0001 and CTW-26-0002", "Contract level only: 2 contracts" or "An ordinary wallet". */
export function matchLine(rows: Target[]) {
  if (!rows.length) return 'No match';
  if (rows[0].tracking === 'wallet') return 'An ordinary wallet';
  if (rows[0].tracking === 'contract')
    return `Contract level only: ${rows.length === 1 ? '1 contract' : `${rows.length} contracts`}`;
  // A project ID can hold commas, so each one is set apart.
  return rows.map((row) => row.projectId).join(' · ');
}

export const matchTarget = (row: Pick<Target, 'instanceId' | 'projectId'>) =>
  row.projectId ?? `contract ${shortContract(row.instanceId ?? '')}`;
/** Whether the vendor of a matched project or contract still needs a person. */
export const vendorOpen = (rows: TreasuryMatch[]) =>
  rows.some((row) => row.instanceId && !row.vendorReviewer);
const vendorState = (row: TreasuryMatch) => {
  if (row.vendorReviewer) return row.vendorName ?? 'none found';
  return row.vendorName ? `${row.vendorName} (suggested)` : 'not reviewed';
};
/** "vendor of CTW-26-0001 from not reviewed to TxPipe", for each project that stayed. */
export function vendorChanges(before: TreasuryMatch[], after: TreasuryMatch[]) {
  return after.flatMap((row) => {
    const old = before.find(
      (b) => b.instanceId === row.instanceId && b.projectId === row.projectId,
    );
    if (!old || !row.instanceId) return [];
    const [from, to] = [vendorState(old), vendorState(row)];
    return from === to && old.vendorEvidence === row.vendorEvidence
      ? []
      : [`vendor of ${matchTarget(row)} from ${from} to ${to}`];
  });
}

export type MatchChoice = 'project' | 'contract' | 'wallet' | 'none';
/** What the public action page says after the decision (`trackedProject` and its neighbours). */
export function matchWrites(choice: MatchChoice, projectIds: string[]): Writes {
  const page = {
    project: `Matched by 1694.io to these vendor projects: ${projectIds.map((id) => id.trim() || '…').join(' · ')}`,
    contract:
      'Tracked at contract level. No vendor project is published for this withdrawal.',
    wallet: 'Paid to an ordinary wallet, so there are no milestones to read.',
    none: 'Not matched to a project yet. This does not mean that nothing was paid.',
  }[choice];
  return {
    record: [],
    recordNote: `Nothing. The action page then reads “${page}” Your evidence and your address stay private.`,
    told: [],
  };
}
/** What the public action page says about the vendor after the decision. */
export const vendorWrites = (
  name: string | null,
  isProject: boolean,
): Writes => ({
  record: [],
  recordNote: `Nothing. The action page then ${
    name ? `reads “Vendor: ${name}”.` : 'names no vendor.'
  }${
    isProject ? ' This counts for every withdrawal that paid this project.' : ''
  } Your evidence and your address stay private.`,
  told: [],
});
