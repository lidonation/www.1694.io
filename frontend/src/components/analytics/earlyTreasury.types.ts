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
  /** The Project Catalyst funds on a confirmed label. */
  catalystFunds: number[];
  sources: Array<{ url: string; supports: string }>;
}

/** The answer of `GET /voters/:stakeKey/payments-before-governance` (#929), newest first. */
export interface WalletEarlyPayments {
  payments: WalletPayment[];
}

export type LabelledEntry = Pick<
  EarlyPayment,
  'id' | 'test' | 'purposeConfirmed' | 'purpose' | 'sources'
>;

/** What one address received of an entry. */
export type WalletPayment = LabelledEntry &
  Pick<EarlyPayment, 'epoch' | 'firstPaidAt' | 'lastPaidAt' | 'paid'> & {
    pot: 'treasury' | 'reserves';
  };

/** The answer of `GET /analytics/treasury-before-governance/catalyst-transfers` (#928). */
export interface CatalystTransfers {
  transfers: CatalystTransfer[];
  funds: Array<{
    fund: number;
    entities: Array<{ slug: string; name: string }>;
  }>;
}

/** `paid` is the whole transfer, also when it covered several funds. */
export type CatalystTransfer = Pick<
  EarlyPayment,
  'id' | 'firstPaidAt' | 'paid' | 'transactions'
> & { funds: number[] };
