import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('committee_epoch_members')
export class CommitteeEpochMember {
  @PrimaryColumn({ type: 'text' })
  network: 'preview' | 'mainnet';
  @PrimaryColumn({ name: 'epoch_no', type: 'integer' })
  epochNo: number;
  @PrimaryColumn({ name: 'cold_credential', type: 'text' })
  coldCredential: string;
  @Column({ name: 'hot_credential', type: 'text', nullable: true })
  hotCredential: string | null;
  @Column({ name: 'voter_aliases', type: 'text', array: true })
  voterAliases: string[];
  @Column({ name: 'expiration_epoch', type: 'integer' })
  expirationEpoch: number;
  @Column({ type: 'boolean' })
  resigned: boolean;
}
