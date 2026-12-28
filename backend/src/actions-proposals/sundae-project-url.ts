import type { ContractSnapshot } from './proposal-detail.contract';

const SUNDAE_TREASURY = 'https://treasury.sundae.fi';

/**
 * A vendor contract's own page on Sundae's treasury site. Without a reading that lists
 * the project there is no link: a wrong ID still loads a page there.
 */
export function sundaeProjectUrl({
  id,
  instance,
  onSundae,
}: Pick<ContractSnapshot, 'id' | 'instance' | 'onSundae'>): string | undefined {
  if (!instance || !onSundae) return undefined;
  // encodeURIComponent leaves brackets as they are, and project IDs contain them.
  const project = encodeURIComponent(id)
    .replaceAll('(', '%28')
    .replaceAll(')', '%29');
  return `${SUNDAE_TREASURY}/budgets/${instance}/project/${project}`;
}

/** The contracts Sundae lists; the others open an empty page there (read 27 December 2026). */
const SUNDAE_BUDGETS: ReadonlySet<string> = new Set([
  // Intersect 2025
  '9e65e4ed7d6fd86fc4827d2b45da6d2c601fb920e8bfd794b8ecc619',
  // Intersect 2026
  '51486a2f1496d4d3a688a9b111971aa9b731ed045d900b601345ca4e',
  // DeFi Liquidity Budget
  '11d31717f2bcf4c30b5c4ad6c6df681c59acd38bddf7441758bda3f2',
]);

export const sundaeBudgetUrl = (instance: string): string | null =>
  SUNDAE_BUDGETS.has(instance)
    ? `${SUNDAE_TREASURY}/budgets/${instance}`
    : null;
