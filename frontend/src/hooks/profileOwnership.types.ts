export type ProfileOwnershipState =
  | 'visitor'
  | 'checking'
  | 'not-owner'
  | 'owner-unclaimed'
  | 'owner-claimed'
  | 'unavailable';

export interface ProfileOwnership {
  state: ProfileOwnershipState;
  isOwner: boolean;
  address: string;
  retry: () => Promise<void>;
}
