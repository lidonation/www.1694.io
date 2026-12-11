/** Canonical server-resolved identity; committee teams use the cold credential. */
export interface TeamIdentity {
  network: 'mainnet' | 'preprod' | 'preview';
  role: 'drep' | 'committee';
  credential: string;
}
