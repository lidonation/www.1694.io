import { z } from 'zod';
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

const nameValue = z.union([z.string(), z.object({ '@value': z.string() })]);
const drepMetadata = z.object({
  body: z.object({ givenName: nameValue.optional() }).optional(),
  givenName: nameValue.optional(),
});
export function pollDrepName(value: unknown): string | null {
  const parsed = drepMetadata.safeParse(value);
  if (!parsed.success) return null;
  const candidate = parsed.data.body?.givenName ?? parsed.data.givenName;
  const text =
    typeof candidate === 'string' ? candidate : candidate?.['@value'];
  return text?.trim() ? text.slice(0, 500) : null;
}
