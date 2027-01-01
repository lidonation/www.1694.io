import record from '../../../../backend/src/treasury-matches/data/mir-withdrawals-2026-12-31.json';
import type {
  EarlyPayment,
  EarlyTreasuryPayments,
} from '@/components/analytics/earlyTreasury.types';

type Label = Pick<EarlyPayment, 'purpose' | 'sources'> &
  Partial<Pick<EarlyPayment, 'catalystFunds'>>;

export const reportLabel: Label = {
  purpose: null,
  sources: [
    {
      url: 'https://www.adaredemptiontransparency.com/investigative-report.pdf',
      supports: 'Section on the MIR transaction, page 65.',
    },
  ],
};

/** The API's answer for the recorded payments (#934), with these labels confirmed. */
export function earlyTreasuryFixture(
  labels: Record<string, Label> = {},
): EarlyTreasuryPayments {
  const group = (pot: string) => {
    const entries = record.entries
      .filter((entry) => entry.pot === pot)
      .sort((a, b) => b.epoch - a.epoch)
      .map((entry): EarlyPayment => {
        const {
          purpose = null,
          sources = [],
          catalystFunds = [],
        } = labels[entry.id] ?? {};
        return {
          id: entry.id,
          epoch: entry.epoch,
          kind: entry.kind === 'transfer' ? 'transfer' : 'round',
          test: entry.id === 'mir-reserves-297-round',
          firstPaidAt: entry.transactions[0].time,
          lastPaidAt: entry.transactions.at(-1)!.time,
          paid: entry.paid,
          recipients: entry.recipients.count,
          wallets: entry.wallets ?? [],
          transactions: entry.transactions.map(({ hash, time }) => ({
            hash,
            at: time,
          })),
          purposeConfirmed: purpose !== null,
          purpose,
          catalystFunds,
          sources,
        };
      });
    const counted = entries.filter(({ test }) => !test);
    return {
      paid: String(
        counted.reduce((sum, { paid }) => sum + BigInt(paid), BigInt(0)),
      ),
      payments: counted.reduce((sum, { recipients }) => sum + recipients, 0),
      entries,
    };
  };
  return { treasury: group('treasury'), reserves: group('reserves') };
}
