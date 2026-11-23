import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { SessionUser } from 'src/auth/session.contract';
import { OptionalSessionGuard } from 'src/auth/guards/optional-session.guard';
import { CommentsService } from './comments.service';

@Controller('comments')
export class CommentsController {
  constructor(private commentsService: CommentsService) {}
  @Header('Cache-Control', 'private, no-store')
  @UseGuards(OptionalSessionGuard)
  @Get(':parentId/:parentEntity')
  async getComments(
    @Param('parentId') parentId: number,
    @Param('parentEntity') parentEntity: string,
    @Req() req: Request & { user?: SessionUser },
  ) {
    return this.commentsService.getComments(
      parentId,
      parentEntity,
      req.user?.stakeKey,
    );
  }

  @Post(':parentId/:parentEntity/add')
  async insertComment(
    @Param('parentId') parentId: number,
    @Param('parentEntity') parentEntity: string,
    @Body('comment') comment: string,
    @Body('voter') voter: string,
    @Body('rootEntity') rootEntity: string,
    @Body('rootEntityId') rootEntityId: number,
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
    @Param('parentId') parentId: number,
    @Param('parentEntity') parentEntity: string,
    @Body('comment') comment: string,
    @Body('voter') voter: string,
  ) {
    return this.commentsService.removeComment(
      parentId,
      parentEntity,
      comment,
      voter,
    );
  }
}
