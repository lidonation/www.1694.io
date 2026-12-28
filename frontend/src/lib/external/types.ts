import type { Preferences } from '@/lib/preferences/types';

export type Network = 'mainnet' | 'preview';
export type Explorer = Preferences['explorer'];
export type ExplorerKind = 'transaction' | 'stakeAddress' | 'address' | 'drep';
export type ExternalKind =
  | ExplorerKind
  | 'govtoolAction'
  | 'adastatAction'
  | 'internalAction'
  | 'govtoolHome'
  | 'registerDrep'
  | 'proposalDiscussion'
  | 'vote';
export type PlainKind = Exclude<
  ExternalKind,
  'govtoolAction' | 'adastatAction' | 'internalAction' | 'vote'
>;
export type ActionId = { id: string; txHash?: string; index?: number };
export type LinkId = string | ActionId;
export type ExternalOptions = { network?: Network; explorer?: Explorer };
export type GovernanceOptions = ExternalOptions & {
  view?: Preferences['governanceActionView'];
  single?: boolean;
  currentActionId?: string;
  internalPageAvailable?: boolean;
};
export type Handoff = {
  href: string;
  destination: string;
  external: boolean;
  govtoolOnly: boolean;
};
