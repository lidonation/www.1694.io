/** A DRep delegation certificate of one stake address, in ledger order. */
export interface ChainCertificate {
  tx_hash: string;
  /** Position among this address's DRep certificates in the same transaction. */
  cert_index: number;
  slot: string;
  epoch: number;
  timestamp: string;
  event_type: 'delegation' | 'deregistration';
  drep_id: string | null;
  chain_id: string | null;
}
