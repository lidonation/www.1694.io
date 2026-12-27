import type {
  TreasuryMatch,
  TreasuryWithdrawal,
} from '@/services/requests/treasuryMatches';
import { shortDate, type Writes } from './reviewCopy';

const ada = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 6 });
/** Exact, to the last lovelace. */
export const adaAmount = (lovelace: string) => {
  const digits = lovelace.padStart(7, '0');
  return `₳${ada.format(`${digits.slice(0, -6)}.${digits.slice(-6)}` as `${number}`)}`;
};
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
