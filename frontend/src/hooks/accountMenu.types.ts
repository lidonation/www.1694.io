import type { ClaimedProfile } from '../../types/api';
import type { ProfileOwnership } from './profileOwnership.types';

export interface AccountMenuModel {
  profileId: string;
  voterId: string;
  address: string;
  walletName: string;
  loginFile: boolean;
  profiles: ClaimedProfile[];
  ownership: ProfileOwnership;
  canClaimProfile: boolean;
  selectProfile: (id: string) => void;
}
