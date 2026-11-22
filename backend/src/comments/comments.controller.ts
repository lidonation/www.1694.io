import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CommentsService } from './comments.service';
import { ZodValidationPipe } from 'src/common/validation';
import {
  addCommentSchema,
  commentParentParamsSchema,
  removeCommentSchema,
} from './comments.schemas';
import type {
  AddCommentInput,
  CommentParentParams,
  RemoveCommentInput,
} from './comments.schemas';

@Controller('comments')
export class CommentsController {
  constructor(private commentsService: CommentsService) {}
  @Get(':parentId/:parentEntity')
  async getComments(
    @Param(new ZodValidationPipe(commentParentParamsSchema))
    { parentId, parentEntity }: CommentParentParams,
  ) {
    return this.commentsService.getComments(parentId, parentEntity);
  }

  @Post(':parentId/:parentEntity/add')
  async insertComment(
    @Param(new ZodValidationPipe(commentParentParamsSchema))
    { parentId, parentEntity }: CommentParentParams,
    @Body(new ZodValidationPipe(addCommentSchema))
    { comment, voter, rootEntity, rootEntityId }: AddCommentInput,
  ) {
    return this.commentsService.insertComment(
      parentId,
      parentEntity,
      comment,
      voter,
      rootEntity,
      rootEntityId,
    );
  }

  @Post(':parentId/:parentEntity/remove')
  async removeComment(
    @Param(new ZodValidationPipe(commentParentParamsSchema))
    { parentId, parentEntity }: CommentParentParams,
    @Body(new ZodValidationPipe(removeCommentSchema))
    { comment, voter }: RemoveCommentInput,
  ) {
    return this.commentsService.removeComment(
      parentId,
      parentEntity,
      comment,
      voter,
    );
  }
}
