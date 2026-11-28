export type DraftOwner = { stakeAddress: string; network: number };

let owner: DraftOwner | null = null;

// Keys holding one account's work; never shared across accounts.
const ACCOUNT_SCOPED_KEYS = ['drep_id_claim_data'];

export function setDraftOwner(stakeAddress: string | null, network: number) {
  owner = stakeAddress ? { stakeAddress, network } : null;
}

export function draftOwner(): DraftOwner | null {
  return owner;
}

export function accountDraftKey(key: string): string | null {
  return owner
    ? `account-draft:${owner.network}:${owner.stakeAddress}:${key}`
    : null;
}

export function scopedStorageKey(key: string | null): string | null {
  if (!key) return null;
  return ACCOUNT_SCOPED_KEYS.includes(key) ? accountDraftKey(key) : key;
}

export function captureDraftKey() {
  const prefix = accountDraftKey('');
  return (key: string) => (prefix ? `${prefix}${key}` : null);
}
