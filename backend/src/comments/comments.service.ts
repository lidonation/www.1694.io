import { Injectable, NotFoundException } from '@nestjs/common';
import { NoteService } from 'src/note/note.service';
import { noteReadId } from 'src/note/note-visibility';
import { CommentParentEntityType } from 'src/entities/comment.entity';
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
    private readonly noteService: NoteService,
  ) {}

  async getComments(parentId: number, parentEntity: string, stakeKey?: string) {
    let id = noteReadId(parentId);
    let entity = parentEntity;
    const visited = new Set<number>();
    while (id && entity === 'comment') {
      if (visited.has(id)) throw new NotFoundException('Note not found!');
      visited.add(id);
      const parent = await this.commentRepository.findById(id);
      if (!parent) throw new NotFoundException('Note not found!');
      id = noteReadId(parent.parentId);
      entity = parent.parentEntity;
    }
    if (!id || entity !== 'note')
      throw new NotFoundException('Note not found!');
    await this.noteService.assertReadableNote(id, stakeKey);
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
    rootEntity: string,
    rootEntityId: number,
  ) {
    // Create the comment
    const savedComment = await this.commentRepository.createComment({
      parentId,
      parentEntity: parentEntity as CommentParentEntityType,
      content: comment,
      voter,
    });

    // Update root note's updatedAt if applicable
    if (rootEntity === 'note') {
      await this.noteRepository.updateTimestamp(rootEntityId);
    }

    // Handle notifications based on parent entity
    await this.handleCommentNotification(
      savedComment,
      parentId,
      parentEntity,
      voter,
    );

    return savedComment;
  }

  async removeComment(
    parentId: number,
    parentEntity: string,
    comment: string,
    voter: string,
  ) {
    const commentToRemove = await this.commentRepository.findSpecificComment(
      parentId,
      parentEntity,
      comment,
      voter,
    );

    if (commentToRemove && commentToRemove.id) {
      return this.commentRepository.delete(commentToRemove.id);
    }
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

      await this.notificationsService.createNotification(
        notificationContent,
        note.author?.id,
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

        await this.notificationsService.createNotification(
          notificationContent,
          signature.id,
          savedComment.createdAt,
        );
      }
    }
  }
}
