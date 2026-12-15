export type FooterWalletNetwork = 'mainnet' | 'preview';

export type CachedRead<T> =
  | { state: 'loading' | 'unavailable' }
  | {
      state: 'available' | 'stale';
      observedAt: string;
      value: T;
      checking?: true;
    };

export type SponsorshipTotals = {
  transactions: string;
  feesLovelace: string | null;
};

export type FooterWalletSnapshot = {
  network: FooterWalletNetwork;
  address: string | null;
  balance: CachedRead<string>;
  sponsorship: CachedRead<SponsorshipTotals>;
};
