import { Column, Entity, ManyToOne } from 'typeorm';
import { Note } from './note.entity';
import { Drep } from './drep.entity';
import { Comment } from './comment.entity';
import { BaseEntity } from '../global';
export enum AttachmentTypeName {
  Link = 'link',
  PDF = 'pdf',
  JPG = 'jpg',
  PNG = 'png',
  WEBP = 'webp',
  GIF = 'gif',
  SVG = 'svg',
}

export enum AttachmentParentEntityType {
  DRep = 'drep',
  Note = 'note',
  Comment = 'comment',
}
@Entity()
export class Attachment extends BaseEntity {
  @Column({ nullable: false, unique: true })
  name: string;

  @Column({ type: 'bytea', nullable: true })
  url: Uint8Array;

  @Column({ type: 'uuid', unique: true, default: () => 'gen_random_uuid()' })
  publicId: string;
  @Column({ type: 'text', nullable: true })
  originalName: string;
  @Column({ type: 'text', nullable: true })
  objectKey: string;
  @Column({ type: 'text', nullable: true })
  mediaType: string;
  @Column({ type: 'integer', default: 0 })
  sizeBytes: number;
  @Column({ type: 'text', nullable: true })
  uploader: string;
  @Column({ type: 'text', default: 'note' })
  kind: string;
  @Column({ type: 'integer', nullable: true })
  intendedNoteId: number;
  @Column({ type: 'integer', nullable: true })
  intendedDrepId: number;
  @Column({ type: 'text', nullable: true })
  budgetSource: string;
  @Column({ type: 'text', nullable: true })
  intendedProposalId: string;
  @Column({ type: 'uuid', nullable: true })
  budgetPublicationId: string;
  @Column({ type: 'timestamp', nullable: true })
  boundAt: Date;
  @Column({ default: true })
  legacy: boolean;

  @Column({
    type: 'enum',
    enum: AttachmentParentEntityType,
    default: AttachmentParentEntityType.DRep,
  })
  parententity: AttachmentParentEntityType;

  @Column({ type: 'int', nullable: true })
  parentid: number;

  @ManyToOne(() => Note, (note) => note.id)
  note: Note;

  @ManyToOne(() => Drep, (drep) => drep.id)
  drep: Drep;

  @ManyToOne(() => Comment, (comment) => comment.id)
  comment: Comment;

  @Column({
    type: 'enum',
    enum: AttachmentTypeName,
    default: AttachmentTypeName.Link,
  })
  attachmentType: AttachmentTypeName;
}
