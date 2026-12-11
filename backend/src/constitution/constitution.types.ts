import type { AnchorCheck } from '../governance-actions/governance-action-record.types';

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

/** The result of checking a fetched text against its anchor hash, as for governance actions. */
export type ConstitutionTextCheck = AnchorCheck;

export type ConstitutionBlock =
  /** A heading inside a section; level 1 is the first level below the section. */
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  /** A list item with the document's marker ("1.", "•"); depth 1 is a top-level list. */
  | { type: 'item'; marker: string; depth: number; text: string }
  | { type: 'row'; header: boolean; cells: string[] };

export interface ConstitutionSection {
  /** Stable for links, built from the part and the section number. */
  slug: string;
  /** Null for a part's text before its first section. */
  title: string | null;
  blocks: ConstitutionBlock[];
}

export interface ConstitutionPart {
  slug: string;
  /** The contents name: "Preamble", "Defined terms", "Article I", "Appendix II". */
  label: string;
  /** The heading as the document gives it; null for text before any part. */
  title: string | null;
  sections: ConstitutionSection[];
}

/** The text in its original language; it is never translated. */
export interface ConstitutionText {
  title: string | null;
  parts: ConstitutionPart[];
}

export interface ConstitutionVersionWithText extends ConstitutionVersion {
  textCheck: ConstitutionTextCheck;
  /** The host the kept text was fetched from, such as the IPFS gateway; null if none was. */
  textSource: string | null;
  /** Null when the text could not be fetched or is not readable text. */
  text: ConstitutionText | null;
}
