import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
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

  @UseGuards(JwtAuthGuard)
  @Post(':parentId/:parentEntity/add')
  async insertComment(
    @Param(new ZodValidationPipe(commentParentParamsSchema))
    { parentId, parentEntity }: CommentParentParams,
    @Body(new ZodValidationPipe(addCommentSchema))
    { comment, rootEntity, rootEntityId }: AddCommentInput,
    @Req() req: Request & { user: { stakeKey: string } },
  ) {
    return this.commentsService.insertComment(
      parentId,
      parentEntity,
      comment,
      req.user?.stakeKey,
      rootEntity,
      rootEntityId,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Post(':parentId/:parentEntity/remove')
  async removeComment(
    @Param(new ZodValidationPipe(commentParentParamsSchema))
    { parentId, parentEntity }: CommentParentParams,
    @Body(new ZodValidationPipe(removeCommentSchema))
    { comment }: RemoveCommentInput,
    @Req() req: Request & { user: { stakeKey: string } },
  ) {
    return this.commentsService.removeComment(
      parentId,
      parentEntity,
      comment,
      req.user?.stakeKey,
    );
  }
}
