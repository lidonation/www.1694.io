import type { DataSource } from 'typeorm';
import type { ProposalListRow } from '../actions-proposals/proposal-list.contract';
import type { PaymentLabel } from './payment-labels.contract';
import { readPaymentLabels } from './payment-labels.reader';

export type LabelledRow = ProposalListRow & {
  /** Null while no confirmed label says what the withdrawal was for. */
  paymentLabel?: PaymentLabel | null;
};

function purposeFilter(label: PaymentLabel | undefined): string[] {
  if (!label) return ['not-confirmed'];
  // Sources without a purpose of ours: October 2021 (#922, R3).
  if (!label.purpose) return [];
  return [label.catalystFunds.length ? 'project-catalyst' : 'other'];
}

/**
 * Adds the confirmed purpose to each MIR withdrawal. The record has none of its own: the label
 * table is the only place that says what a payment was for (#924).
 */
export async function withPaymentLabels(
  db: Pick<DataSource, 'query'> | undefined,
  rows: readonly ProposalListRow[],
): Promise<LabelledRow[]> {
  const ids = rows.flatMap((row) => (row.mirWithdrawal ? [row.id] : []));
  if (!ids.length || !db) return [...rows];
  // The records are of mainnet on every network. One cycle holds only some of the payments, so
  // a label for another is no fault to log.
  const labels = await readPaymentLabels(db, 'mainnet', ids);
  return rows.map((row) => {
    if (!row.mirWithdrawal) return row;
    const label = labels.get(row.id);
    return {
      ...row,
      title: label?.purpose ?? row.title,
      filters: { ...row.filters, purpose: purposeFilter(label) },
      paymentLabel: label ?? null,
    };
  });
}
