import { Entity, Column, ManyToOne, OneToMany, Unique } from 'typeorm';
import { Drep } from './drep.entity';
import { BaseEntity } from '../global';
import { Reaction } from './reaction.entity';
import { Signature } from './signatures.entity';

@Entity()
@Unique('UQ_note_drep_title', ['drep', 'title'])
export class Note extends BaseEntity {
  @Column({ nullable: false })
  title: string;

  @Column({ type: 'integer', default: 1 })
  version: number;

  @Column({ type: 'timestamp', nullable: true })
  editedAt: Date | null;

  @Column({ type: 'timestamp', nullable: true })
  publishedAt: Date | null;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  links: { text: string; url: string }[];

  @Column({ type: 'jsonb', default: () => "'[]'" })
  attachments: number[];

  @Column('simple-array', { nullable: true })
  tag: string[];

  @Column({ nullable: false })
  content: string;

  @ManyToOne(() => Drep, (drep) => drep.id)
  drep: Drep; // This is the Drep/ drep page that the note belongs to/will be hosted by

  @ManyToOne(() => Signature, (signature) => signature.id)
  author: Signature; // This is the Signature/ user that wrote the note

  @Column()
  visibility: string;

  @OneToMany(() => Reaction, (reaction) => reaction.note, {
    onDelete: 'CASCADE',
  })
  reactions: Reaction[];
}
