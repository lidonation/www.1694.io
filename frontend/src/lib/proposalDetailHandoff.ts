import { externalHandoff } from './external/urls';
import type { ExternalOptions, Handoff } from './external/types';

export function budgetProposalHandoff(
  id: string,
  options?: ExternalOptions,
): Handoff {
  const handoff = externalHandoff('proposalDiscussion', '', options);
  return {
    ...handoff,
    href: new URL(`/budget_discussion/${encodeURIComponent(id)}`, handoff.href)
      .href,
  };
}
