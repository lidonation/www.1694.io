import type { ContractSnapshot } from './proposal-detail.contract';

const SUNDAE_TREASURY = 'https://treasury.sundae.fi';

/** A vendor contract's own page on Sundae's treasury site. */
export function sundaeProjectUrl({
  id,
  instance,
}: Pick<ContractSnapshot, 'id' | 'instance'>): string | undefined {
  if (!instance) return undefined;
  // encodeURIComponent leaves brackets as they are, and project IDs contain them.
  const project = encodeURIComponent(id)
    .replaceAll('(', '%28')
    .replaceAll(')', '%29');
  return `${SUNDAE_TREASURY}/budgets/${instance}/project/${project}`;
}
