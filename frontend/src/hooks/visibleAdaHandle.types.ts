export type CheckedAdaHandle = {
  handle: string;
  kind: 'handle' | 'nft_subhandle' | 'drep';
  checkedAt: string;
};

export type HandleBatch = {
  results: Record<string, CheckedAdaHandle | null>;
  pending: string[];
};

export type VisibleHandleOptions = {
  /** Change this when reusing rows across pages or filters. */
  pageKey?: string | number;
  network?: 'preview' | 'mainnet';
};
