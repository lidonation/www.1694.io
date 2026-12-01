export interface ChainCertificate {
  tx_hash: string;
  cert_index: number;
  tx_index: number;
  slot: string;
  epoch: number;
  timestamp: string;
  event_type: 'delegation' | 'deregistration';
  drep_id: string | null;
  chain_id: string | null;
}
export interface ChainHistory {
  network: 'preview' | 'mainnet';
  block_hash: string;
  slot: string;
  certificates: ChainCertificate[];
}
