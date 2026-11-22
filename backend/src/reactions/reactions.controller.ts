import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { createReactionSchema } from 'src/dto/createReactionDto';
import type { createReactionDto } from 'src/dto/createReactionDto';
import { ReactionsService } from './reactions.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt.guard';
import { ZodValidationPipe } from 'src/common/validation';

@UseGuards(JwtAuthGuard)
@Controller('reactions')
export class ReactionsController {
  constructor(private reactionsService: ReactionsService) {}
  @Post('add')
  async createReaction(
    @Body(new ZodValidationPipe(createReactionSchema))
    reactionBody: createReactionDto,
  ) {
    return this.reactionsService.insertReaction(
      reactionBody.parentId,
      reactionBody.parentEntity,
      reactionBody.type,
      reactionBody.voter,
    );
  }

  @Post('remove')
  async removeReaction(
    @Body(new ZodValidationPipe(createReactionSchema))
    reactionBody: createReactionDto,
  ) {
    return this.reactionsService.removeReaction(
      reactionBody.parentId,
      reactionBody.parentEntity,
      reactionBody.type,
      reactionBody.voter,
    );
  }
}
