/** The answer of `GET /analytics/treasury-before-governance` (#925). Amounts are lovelace in text. */
export interface EarlyTreasuryPayments {
  treasury: EarlyPaymentGroup;
  reserves: EarlyPaymentGroup;
}

export interface EarlyPaymentGroup {
  paid: string;
  payments: number;
  entries: EarlyPayment[];
}

export interface EarlyPayment {
  id: string;
  epoch: number;
  kind: 'transfer' | 'round';
  /** Listed, and in no total. */
  test: boolean;
  firstPaidAt: string;
  lastPaidAt: string;
  paid: string;
  recipients: number;
  /** Filled for the large transfers only. */
  wallets: Array<{ stakeAddress: string; paid: string }>;
  transactions: Array<{ hash: string; at: string }>;
  purposeConfirmed: boolean;
  purpose: string | null;
  sources: Array<{ url: string; supports: string }>;
}
