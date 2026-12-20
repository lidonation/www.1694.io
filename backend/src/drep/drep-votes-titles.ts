import { withActionTitles } from '../governance-actions/action-titles';
import type { GatewayActions } from '../governance/gateway-actions';

type TitledVote = {
  proposal_tx_hash: string | null;
  gov_action_proposal_index: number | null;
  proposal?: { title: string | null } | null;
};

export async function titleVotesPage<
  P extends { data: V[] },
  V extends TitledVote,
>(gateway: GatewayActions | undefined, page: P): Promise<P> {
  const data = await withActionTitles(
    gateway,
    page.data,
    (v) =>
      v.proposal_tx_hash && v.gov_action_proposal_index !== null
        ? `${v.proposal_tx_hash}#${v.gov_action_proposal_index}`
        : null,
    (v) => v.proposal?.title,
    (v, title) => ({ ...v, proposal: { ...v.proposal, title } }),
  );
  return { ...page, data };
}
