export type ConstitutionNetwork = 'mainnet' | 'preview';

export interface ConstitutionAnchor {
  url: string;
  hash: string;
}

export interface LedgerConstitution {
  anchor: ConstitutionAnchor;
  guardrailsScriptHash: string | null;
}

export interface ConstitutionVersion {
  id: string;
  name: string;
  status: 'in_force' | 'replaced' | 'not_ratified' | 'proposed' | 'unknown';
  actionId: string | null;
  transactionReference: string | null;
  submittedEpoch: number | null;
  submittedAt: string | null;
  ratifiedEpoch: number | null;
  enteredForceEpoch: number | null;
  /** Inclusive last epoch in force; null if current or not known. */
  leftForceEpoch: number | null;
  expiryEpoch: number | null;
  droppedEpoch: number | null;
  /** The constitution document anchor, not the action's rationale anchor. */
  anchor: ConstitutionAnchor | null;
  guardrailsScriptHash: string | null;
}

export interface ConstitutionHistory {
  network: ConstitutionNetwork;
  /** An unmatched ledger answer is valid, but its version is not in this index. */
  ledgerStatus: 'matched' | 'unmatched' | 'unavailable';
  inForceVersionId: string | null;
  ledgerConstitution: LedgerConstitution | null;
  versions: ConstitutionVersion[];
}
