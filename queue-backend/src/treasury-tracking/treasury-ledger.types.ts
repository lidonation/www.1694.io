/** What the movement rules read and write: docs/specs/864-treasury-tracking.md#movements. */

/** Amounts by asset, each in its smallest unit. Ada is `lovelace`. */
export type Amounts = Map<string, bigint>;

export type ContractAction =
  | 'reorganize'
  | 'sweep_treasury'
  | 'fund'
  | 'disburse'
  | 'withdraw'
  | 'adjudicate'
  | 'modify'
  | 'sweep_vendor'
  | 'malformed';

export interface StoredOutput {
  /** `txhash#index`: for an input, the output it spends. */
  ref: string;
  address: string;
  /** The payment credential, when it is a script. */
  script: string | null;
  amounts: Record<string, string>;
  /** Only on outputs of the instance's own vendor contract. */
  datum?: string;
}

/** One transaction as stored for one instance. */
export interface TreasuryTransaction {
  txHash: string;
  blockHash: string;
  blockHeight: number;
  blockIndex: number;
  blockTime: Date;
  /** Null when the transaction set no start. */
  validFrom: Date | null;
  actions: ContractAction[];
  inputs: StoredOutput[];
  outputs: StoredOutput[];
  /** Taken from the reward account of the instance's own treasury contract. */
  withdrawn: string;
  donation: string;
  note: unknown;
}

export interface TrackedInstance {
  instanceId: string;
  treasuryScriptHash: string;
  vendorScriptHash: string | null;
  /** The tip of the last complete read that balanced; null before the first. */
  readBlock: number | null;
  /** Its last balance check failed. */
  unbalanced: boolean;
  /** The saved contract as this run found it; another run's save changes it. */
  version: string;
}

/** What the chain says an instance has, apart from its transactions. */
export interface Holdings {
  /** At both contracts. */
  held: Amounts;
  /** Lovelace in the reward account of the treasury contract, not collected yet. */
  uncollected: bigint;
}

export type MovementKind =
  // Between a contract and the outside
  | 'withdrawal'
  | 'other_in'
  | 'moved_in'
  | 'paid'
  | 'returned'
  | 'moved_out'
  | 'deposit_out'
  | 'sent_out'
  // Inside one instance
  | 'funded'
  | 'cancelled'
  // Events that move no money. A pause or resume has the amount of its milestones.
  | 'paused'
  | 'resumed'
  | 'changed'
  | 'evidence'
  | 'reorganized';

export interface MovementRow {
  tx_hash: string;
  kind: MovementKind;
  asset: string | null;
  amount: string | null;
  counterparty: string | null;
  funding_output: string | null;
}

export interface ProjectRow {
  funding_output: string;
  project_id: string | null;
  title: string | null;
  vendor_name: string | null;
  is_test: boolean;
}

export type MilestoneState =
  'scheduled' | 'paused' | 'paid' | 'cancelled' | 'replaced';

export interface MilestoneRow {
  funding_output: string;
  position: number;
  asset: string;
  amount: string;
  label: string | null;
  claim_from: string;
  state: MilestoneState;
  changed_tx: string;
}

export interface InstanceLedger {
  projects: ProjectRow[];
  milestones: MilestoneRow[];
  movements: MovementRow[];
}

export const addTo = (total: Amounts, asset: string, amount: bigint) =>
  total.set(asset, (total.get(asset) ?? 0n) + amount);
