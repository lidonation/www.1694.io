let owner: string | null = null;

// Keys holding one account's work or signing material; never shared across accounts.
const ACCOUNT_SCOPED_KEYS = [
  'metadataJsonLd',
  'metadataJsonHash',
  'drep_id_claim_data',
  'isUpdating',
  'signatures',
];

export function setDraftOwner(stakeAddress: string | null, network: number) {
  owner = stakeAddress ? `${network}:${stakeAddress}` : null;
}

export function accountDraftKey(key: string): string | null {
  return owner ? `account-draft:${owner}:${key}` : null;
}

export function scopedStorageKey(key: string | null): string | null {
  if (!key) return null;
  return ACCOUNT_SCOPED_KEYS.includes(key) ? accountDraftKey(key) : key;
}

export function captureDraftKey() {
  const prefix = accountDraftKey('');
  return (key: string) => (prefix ? `${prefix}${key}` : null);
}
