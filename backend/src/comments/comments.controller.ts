import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Signature } from '../entities/signatures.entity';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt.guard';
import { CommentsService } from './comments.service';
import { ZodValidationPipe } from '../common/validation';
import { ResponseWritePipe } from '../interactions/response-write.pipe';
import {
  addCommentSchema,
  commentParentParamsSchema,
  removeCommentSchema,
  responsePagingSchema,
} from './comments.schemas';
import type {
  AddCommentInput,
  CommentParentParams,
  RemoveCommentInput,
} from './comments.schemas';
import type { ResponsePaging } from '../interactions/interactions.contract';

@Controller('comments')
export class CommentsController {
  constructor(private commentsService: CommentsService) {}
  @Get(':parentId/:parentEntity')
  @UseGuards(OptionalJwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  @Header('Vary', 'Cookie')
  getComments(
    @Param(new ZodValidationPipe(commentParentParamsSchema))
    { parentId, parentEntity }: CommentParentParams,
    @Query(new ZodValidationPipe(responsePagingSchema)) paging: ResponsePaging,
    @Req() req: Request & { user?: Signature },
  ) {
    return this.commentsService.getComments(
      parentId,
      parentEntity,
      req.user?.stakeKey,
      paging,
    );
  }

  @Post(':parentId/:parentEntity/add')
  @UseGuards(JwtAuthGuard)
  insertComment(
    @Param(new ZodValidationPipe(commentParentParamsSchema))
    { parentId, parentEntity }: CommentParentParams,
    @Body(new ResponseWritePipe(addCommentSchema)) { comment }: AddCommentInput,
    @Req() req: Request & { user: Signature },
  ) {
    return this.commentsService.insertComment(
      parentId,
      parentEntity,
      comment,
      req.user.stakeKey,
    );
  }

  @Post(':parentId/:parentEntity/remove')
  @UseGuards(JwtAuthGuard)
  removeComment(
    @Param(new ZodValidationPipe(commentParentParamsSchema))
    { parentId, parentEntity }: CommentParentParams,
    @Body(new ZodValidationPipe(removeCommentSchema))
    { id }: RemoveCommentInput,
    @Req() req: Request & { user: Signature },
  ) {
    return this.commentsService.removeComment(
      parentId,
      parentEntity,
      id,
      req.user.stakeKey,
    );
  }
}
