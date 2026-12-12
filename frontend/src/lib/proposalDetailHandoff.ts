import { externalConfig } from './external/config';
import { externalHandoff } from './external/urls';
import type { ExternalOptions, Handoff } from './external/types';

/** The network's GovTool budget discussion for one source proposal. */
export function budgetProposalHandoff(
  id: string,
  options?: ExternalOptions,
): Handoff {
  const handoff = externalHandoff('proposalDiscussion', '', options);
  return {
    ...handoff,
    href: new URL(
      `${externalConfig.govtoolPaths.budgetDiscussion}${encodeURIComponent(id)}`,
      handoff.href,
    ).href,
  };
}

/** Catalyst Explorer search for a proposer's Catalyst history. */
export function catalystExplorerSearch(proposer: string) {
  const url = new URL(externalConfig.catalystExplorerSearch);
  url.searchParams.set('search', proposer);
  return url.href;
}
