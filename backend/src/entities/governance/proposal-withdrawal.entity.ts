import { Entity, Column, PrimaryColumn } from 'typeorm';
@Entity('proposal_withdrawals')
export class ProposalWithdrawal {
  @PrimaryColumn({ name: 'proposal_id', type: 'text' })
  proposalId: string;
  @PrimaryColumn({ name: 'stake_address', type: 'text' })
  stakeAddress: string;
  @Column({ name: 'amount_lovelace', type: 'bigint' })
  amountLovelace: string;
  @Column({ name: 'is_script', type: 'boolean' })
  isScript: boolean;
}
