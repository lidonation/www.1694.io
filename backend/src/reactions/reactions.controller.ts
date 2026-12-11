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
import type { Request } from 'express';
import type { Signature } from '../entities/signatures.entity';
import { createReactionSchema } from '../dto/createReactionDto';
import type { createReactionDto } from '../dto/createReactionDto';
import { ReactionsService } from './reactions.service';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt.guard';
import { ZodValidationPipe } from '../common/validation';
import { commentParentParamsSchema } from '../comments/comments.schemas';
import type { CommentParentParams } from '../comments/comments.schemas';

@Controller('reactions')
export class ReactionsController {
  constructor(private reactionsService: ReactionsService) {}
  @Get(':parentId/:parentEntity')
  @UseGuards(OptionalJwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  @Header('Vary', 'Cookie')
  getReactions(
    @Param(new ZodValidationPipe(commentParentParamsSchema))
    { parentId, parentEntity }: CommentParentParams,
    @Req() req: Request & { user?: Signature },
  ) {
    return this.reactionsService.getReactions(
      parentId,
      parentEntity,
      req.user?.stakeKey,
    );
  }
  @Post('add')
  @UseGuards(JwtAuthGuard)
  createReaction(
    @Body(new ZodValidationPipe(createReactionSchema)) body: createReactionDto,
    @Req() req: Request & { user: Signature },
  ) {
    return this.reactionsService.insertReaction(
      body.parentId,
      body.parentEntity,
      body.type,
      req.user.stakeKey,
    );
  }
  @Post('remove')
  @UseGuards(JwtAuthGuard)
  removeReaction(
    @Body(new ZodValidationPipe(createReactionSchema)) body: createReactionDto,
    @Req() req: Request & { user: Signature },
  ) {
    return this.reactionsService.removeReaction(
      body.parentId,
      body.parentEntity,
      body.type,
      req.user.stakeKey,
    );
  }
}
