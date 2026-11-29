import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('governance_stake_epochs')
export class GovernanceStakeEpoch {
  @PrimaryColumn({ type: 'text' })
  body: 'drep' | 'spo';

  @PrimaryColumn({ name: 'epoch_no', type: 'integer' })
  epochNo: number;

  @Column({ name: 'expected_members', type: 'integer' })
  expectedMembers: number;

  @Column({ type: 'boolean', default: false })
  complete: boolean;

  @Column({ type: 'text' })
  source: string;

  @Column({ name: 'captured_at', type: 'timestamptz', default: () => 'now()' })
  capturedAt: Date;
}
