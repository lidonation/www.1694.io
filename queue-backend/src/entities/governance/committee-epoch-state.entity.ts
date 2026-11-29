import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('committee_epoch_states')
export class CommitteeEpochState {
  @PrimaryColumn({ type: 'text' })
  network: 'preview' | 'mainnet';
  @PrimaryColumn({ name: 'epoch_no', type: 'integer' })
  epochNo: number;
  @Column({ type: 'text' })
  source: string;
  @Column({ type: 'boolean', default: false })
  complete: boolean;
  @Column({ name: 'expected_member_count', type: 'integer' })
  expectedMemberCount: number;
  @Column({ type: 'text' })
  confidence: 'normal' | 'no_confidence';
  @Column({ name: 'threshold_numerator', type: 'integer', nullable: true })
  thresholdNumerator: number | null;
  @Column({ name: 'threshold_denominator', type: 'integer', nullable: true })
  thresholdDenominator: number | null;
  @Column({
    name: 'snapshotted_at',
    type: 'timestamptz',
    default: () => 'now()',
  })
  snapshottedAt: Date;
}
