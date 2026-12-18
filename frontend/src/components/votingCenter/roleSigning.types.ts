import type { Choice } from '@/services/requests/votingCenter';

export type SigningTransaction = {
  txHash: string;
  expiresAt: string;
  feeLovelace: string;
  walletRequired?: boolean;
  offlinePaymentAvailable?: boolean;
  votes: { action: string; choice: Choice; title?: string | null }[];
  state:
    | 'awaiting_signature'
    | 'awaiting_wallet'
    | 'ready'
    | 'expired'
    | 'pending'
    | 'submitted'
    | 'confirmed'
    | 'rejected';
  file: {
    name: string;
    envelope: { type: string; description: string; cborHex: string };
  };
  commands: { sign: string; txid: string; witness: string };
};

export type SigningProof =
  | {
      method: 'cardano-signer' | 'payment-cardano-signer';
      signature: string;
      publicKey: string;
    }
  | { method: 'cardano-cli' | 'wallet' | 'payment-wallet'; witness: string };

export type SigningBatch = {
  // A rebuild must use a new ID so signatures never carry over.
  id: string;
  transactions: readonly SigningTransaction[];
  reopened?: boolean;
};

export type SigningLoad =
  | { state: 'loading' | 'locked' }
  | { state: 'failed'; retry: () => void }
  | { state: 'loaded'; batch: SigningBatch };

export type SigningActions = {
  // Verification must persist the proof without broadcasting any transaction.
  verify: (
    batchId: string,
    txHash: string,
    proof: SigningProof,
  ) => Promise<void>;
  // The host must enforce the same all-verified gate, including across tabs, and make retries idempotent.
  send: (batchId: string) => Promise<void>;
  // CIP-30 partial signature for the fee inputs, not for the voting role.
  signPayment?: (tx: SigningTransaction) => Promise<string>;
  connectPaymentWallet?: () => void;
  preferOfflinePayment?: boolean;
  // Provide only after establishing that the connected wallet holds this role's key.
  signWithWallet?: (tx: SigningTransaction) => Promise<string>;
};
