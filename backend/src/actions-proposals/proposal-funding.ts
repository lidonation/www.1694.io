import type { ActionDistribution } from '../treasury-contracts/action-distribution';
import { agreementPaid } from './agreement.contract';
import type { ProposalFigure, ProposalListRow } from './proposal-list.contract';

/** A lump-sum award names who was paid, not what they asked for. Nobody asked for a MIR withdrawal. */
export const requestedFigure = (row: ProposalListRow): ProposalFigure =>
  row.kind === 'award' &&
  !row.memberRequest &&
  !row.agreement &&
  !row.mirWithdrawal
    ? {
        availability: 'not published',
        reason: 'The recipient amount asked for is not published.',
      }
    : row.requested;

/** An amount in its own currency, or why there is none. A missing amount is never zero. */
export type FundingAmount =
  | { value: number; currency: 'ADA' | 'USDM' }
  | {
      availability: Extract<ProposalFigure, { reason: string }>['availability'];
    };
export type ProposalFunding = Record<
  'requested' | 'awarded' | 'distributed',
  FundingAmount
>;

const amount = (figure: ProposalFigure): FundingAmount =>
  'value' in figure
    ? { value: figure.value, currency: 'ADA' }
    : { availability: figure.availability };

/** The three figures of the proposal page, for a list. */
export function proposalFunding(
  row: ProposalListRow,
  live: Pick<ActionDistribution, 'paid'> | null,
): ProposalFunding {
  const requested = amount(requestedFigure(row));
  // An agreement in USDM has no ada figures, so its own amounts stand in for them.
  if (row.agreement?.currency === 'USDM')
    return {
      requested,
      awarded:
        row.agreement.total === null
          ? { availability: 'not published' }
          : { value: row.agreement.total, currency: 'USDM' },
      distributed: { value: agreementPaid(row.agreement), currency: 'USDM' },
    };
  return {
    requested,
    awarded: amount(row.awarded),
    distributed: amount(live?.paid ?? row.paid),
  };
}
