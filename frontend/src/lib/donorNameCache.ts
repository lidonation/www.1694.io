import type { QueryClient } from '@tanstack/react-query';
import type {
  TreasuryAnalytics,
  TreasuryDonorWallet,
} from '@/components/analytics/treasury.types';
import { donorNamesQueryKey } from '@/services/requests/donorNames';

/**
 * The public Treasury read is cached for a minute, so a refetch would show the
 * old line. Write the holder's own line into every cached period instead.
 */
export function showDonorName(
  client: QueryClient,
  references: readonly string[],
  stakeAddress: string,
  name: TreasuryDonorWallet['name'],
) {
  client.setQueriesData<TreasuryAnalytics>(
    { queryKey: ['analytics', 'treasury'] },
    (data) => {
      const donations = data?.donations.data;
      if (!data || !donations) return data;
      const rows = donations.rows.map((row) =>
        references.includes(row.reference)
          ? {
              ...row,
              wallets: row.wallets.map((wallet) =>
                wallet.stakeAddress === stakeAddress
                  ? { ...wallet, name }
                  : wallet,
              ),
            }
          : row,
      );
      return {
        ...data,
        donations: { ...data.donations, data: { ...donations, rows } },
      };
    },
  );
  void client.invalidateQueries({ queryKey: donorNamesQueryKey });
}
