import reasons from './poll-response.en.json';
import type { BudgetEligibility } from './budget-interaction.contract';
export function pollResponseMetadata(
  reason: BudgetEligibility['reason'],
  network: string | null,
) {
  return {
    reasonText: reason ? reasons[reason] : null,
    network:
      network && ['mainnet', 'preview', 'preprod'].includes(network)
        ? network
        : null,
    publishedTo: 'GovTool' as const,
  };
}
