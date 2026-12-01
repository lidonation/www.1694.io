import { UPLOAD_DEFAULT_API_ORIGIN } from '../attachment/upload-contract';
import { noteUnavailable, rethrowRemovedNote } from 'src/note/note-deleter';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException, NotFoundException } from '@nestjs/common';
import {
  UploadAccess,
  uploadNoteTarget,
  requireUploadNoteRead,
} from '../attachment/upload-access';
import {
  bindResponseUploads,
  responseNoteId,
  uploadReceipts,
} from '../attachment/upload-bindings';
import { Injectable, Logger } from '@nestjs/common';
import { NotificationsService } from 'src/notifications/notifications.service';
import { CommentRepository } from 'src/repository/voltaire/comment.repository';
import { NoteRepository } from 'src/repository/voltaire/note.repository';
import { SignatureRepository } from 'src/repository/voltaire/signature.repository';

@Injectable()
export class CommentsService {
  constructor(
    private readonly commentRepository: CommentRepository,
    private readonly noteRepository: NoteRepository,
    private readonly signatureRepository: SignatureRepository,
    private readonly notificationsService: NotificationsService,
    @InjectDataSource() private readonly db: DataSource,
    private readonly access: UploadAccess,
    private readonly config: ConfigService,
  ) {}

  async getComments(parentId: number, parentEntity: string) {
    return await this.commentRepository.getCommentsWithReactionsAndReplies(
      parentId,
      parentEntity,
    );
  }

  async insertComment(
    parentId: number,
    parentEntity: string,
    comment: string,
    voter: string,
    _rootEntity: string,
    _rootEntityId: number,
  ) {
    if (!voter) throw new UnauthorizedException();
    const reader = await this.access.reader(voter);
    let noteId: number;
    const savedComment = await this.db
      .transaction(async (manager) => {
        noteId = await responseNoteId(manager, parentId, parentEntity);
        requireUploadNoteRead(
          await uploadNoteTarget(manager, noteId),
          reader,
          true,
        );
        // A referenced parent may be deleted concurrently; lock it before storing the reply.
        if (parentEntity === 'comment') {
          const [parent] = await manager.query<{ id: number }[]>(
            'SELECT id FROM comment WHERE id=$1 AND "deletedAt" IS NULL FOR SHARE',
            [parentId],
          );
          if (!parent) throw noteUnavailable();
        }
        const [saved] = await manager.query<{ id: number; createdAt: Date }[]>(
          `INSERT INTO comment("parentId","parentEntity",content,voter) VALUES ($1,$2,$3,$4) RETURNING *`,
          [parentId, parentEntity, comment, voter],
        );
        const attachments = await bindResponseUploads(
          manager,
          saved.id,
          noteId,
          voter,
          comment,
          this.config.get<string>('PUBLIC_API_ORIGIN') ||
            UPLOAD_DEFAULT_API_ORIGIN,
        );
        return {
          ...saved,
          attachments,
          uploads: await uploadReceipts(manager, saved.id, 'response'),
        };
      })
      .catch((error) => {
        if (error instanceof NotFoundException) throw noteUnavailable();
        return rethrowRemovedNote(error);
      });
    // The note comes from the stored reply chain, never from the request body.
    await this.noteRepository.updateTimestamp(noteId);

    // Handle notifications based on parent entity
    await this.handleCommentNotification(
      savedComment,
      parentId,
      parentEntity,
      voter,
    ).catch(() =>
      new Logger('CommentsService').warn(
        'Response stored; its notification could not be delivered.',
      ),
    );

    return savedComment;
  }

  async removeComment(
    parentId: number,
    parentEntity: string,
    comment: string,
    voter: string,
  ) {
    if (!voter) throw new UnauthorizedException();
    return this.db.transaction(async (manager) => {
      const rows = await manager.query<{ id: number }[]>(
        `SELECT id FROM comment WHERE "parentId"=$1 AND "parentEntity"=$2 AND content=$3 AND voter=$4 AND "deletedAt" IS NULL FOR UPDATE`,
        [parentId, parentEntity, comment, voter],
      );
      for (const row of rows)
        await manager.query('DELETE FROM comment WHERE id=$1', [row.id]);
      return { removed: rows.length };
    });
  }

  private async handleCommentNotification(
    savedComment: any,
    parentId: number,
    parentEntity: string,
    voter: string,
  ) {
    switch (parentEntity) {
      case 'note':
        await this.handleNoteCommentNotification(savedComment, parentId, voter);
        break;
      case 'comment':
        await this.handleReplyNotification(savedComment, parentId, voter);
        break;
      default:
        break;
    }
  }

  private async handleNoteCommentNotification(
    savedComment: any,
    noteId: number,
    voter: string,
  ) {
    const note = await this.noteRepository.findWithAuthor(noteId);

    if (note && voter !== note?.author?.stakeKey) {
      const notificationContent =
        this.notificationsService.newCommentOnNoteNotification(
          new Date(note?.createdAt).getTime(),
          note?.author?.voterId,
          voter,
        );

      await this.notificationsService.createNoteNotification(
        notificationContent,
        note.author?.id,
        noteId,
        'note',
      );
    }
  }

  private async handleReplyNotification(
    savedComment: any,
    parentCommentId: number,
    voter: string,
  ) {
    const parentComment =
      await this.commentRepository.findById(parentCommentId);

    if (parentComment && parentComment.voter !== voter) {
      const signature = await this.signatureRepository.findByStakeKey(
        parentComment.voter,
      );

      if (signature) {
        const notificationContent =
          this.notificationsService.newReplyToCommentNotification(voter);

        await this.notificationsService.createNoteNotification(
          notificationContent,
          signature.id,
          parentCommentId,
          'comment',
          savedComment.createdAt,
        );
      }
    }
  }
}
