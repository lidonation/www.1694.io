import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('governance_stake_epoch_members')
export class GovernanceStakeEpochMember {
  @PrimaryColumn({ type: 'text' })
  body: 'drep' | 'spo';

  @PrimaryColumn({ name: 'epoch_no', type: 'integer' })
  epochNo: number;

  @PrimaryColumn({ type: 'text' })
  voter: string;

  @Column({ name: 'amount_lovelace', type: 'bigint' })
  amountLovelace: string;

  @Column({ type: 'boolean' })
  active: boolean;

  /** null is unknown; 'none' is a verified absence of an automatic default. */
  @Column({ name: 'default_vote', type: 'text', nullable: true })
  defaultVote: 'none' | 'abstain' | 'no_confidence' | null;
}
