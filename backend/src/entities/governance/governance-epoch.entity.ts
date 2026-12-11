import { Entity, Column, PrimaryColumn } from 'typeorm';
@Entity('governance_epochs')
export class GovernanceEpoch {
  @PrimaryColumn({ name: 'epoch_no', type: 'integer' })
  epochNo: number;
  @Column({ name: 'start_time', type: 'timestamptz' })
  startTime: Date;
  @Column({ name: 'end_time', type: 'timestamptz' })
  endTime: Date;
}
