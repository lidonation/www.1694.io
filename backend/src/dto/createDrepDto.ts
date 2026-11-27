import { ClaimProof } from '../drep/claim.contract';

export class createDrepDto {
  claimProof?: ClaimProof;
  stake_addr?: string;
  voter_id?: string;
  drep_bech32?: string;
  signatures: {
    signature: string;
    key: string;
    type: 'drep' | 'signer';
  }[];
}
