import { BaseImmutableEntity } from '../global';
import type { NoticeContent } from '../notifications/shared/notice-content';
import { Column, Entity, Unique } from 'typeorm';

//for reference to the notifications
@Entity()
@Unique('uq_notification_recipient_dedupe', ['recipient', 'dedupeKey'])
export class Notification extends BaseImmutableEntity {
  declare id: number;

  @Column({ type: 'integer', nullable: true })
  sourceNoteId: number | null;

  @Column()
  title: string;

  @Column()
  message: string;

  /** Kind, values and links for rendering in another language; null on older rows. */
  @Column({ type: 'jsonb', nullable: true })
  content: NoticeContent | null;

  @Column({
    type: 'enum',
    enum: ['info', 'warning', 'error'],
    default: 'info',
  })
  type: string;

  declare createdAt: Date;

  @Column({ default: false })
  isRead: boolean;

  @Column({ default: false })
  isArchived: boolean;

  declare deletedAt: Date;

  @Column({ default: false })
  isPersistent: boolean;

  @Column({ nullable: true })
  recipient: string;

  @Column({ type: 'text', nullable: true })
  dedupeKey: string | null;

  /** The vote a signer's `proposalVote` notice is about; unique per recipient. */
  @Column({ type: 'text', nullable: true })
  voteKey: string | null;

  @Column({ type: 'integer', nullable: true })
  epoch: number | null;

  @Column({ type: 'text', nullable: true })
  sourceResponseId: string | null;

  @Column({ type: 'text', nullable: true })
  visibleToDelegatorsOf: string | null;
}
