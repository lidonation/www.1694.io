/**
 * The governance action's transaction. DRep timeline entries carry the vote's
 * own transaction in txHash, and the action's in proposal.txHash.
 */
export const governanceActionTxHash = (item: unknown): string | undefined => {
  const vote = item as {
    proposal?: { txHash?: string | null };
    txHash?: string | null;
    tx_hash?: string | null;
  } | null;
  return vote?.proposal?.txHash || vote?.txHash || vote?.tx_hash || undefined;
};
