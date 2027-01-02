import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  EntityReviewerGuard,
  type EntityReviewRequest,
} from '../auth/guards/entity-reviewer.guard';
import { ZodValidationPipe } from '../common/validation';
import { KindReviewService } from './kind-review.service';
import {
  decideKindSchema,
  kindReviewPageSchema,
  workItemIdSchema,
  type DecideKind,
  type KindReviewPageQuery,
  type WorkKey,
} from './kinds-of-work.contract';

@Controller('entity-review/kinds')
@UseGuards(EntityReviewerGuard)
export class KindReviewController {
  constructor(private readonly kinds: KindReviewService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @Query(new ZodValidationPipe(kindReviewPageSchema))
    page: KindReviewPageQuery,
    @Req() req: EntityReviewRequest,
  ) {
    return this.kinds.list(req.entityReviewer, page);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  detail(
    @Param('id', new ZodValidationPipe(workItemIdSchema)) key: WorkKey,
    @Req() req: EntityReviewRequest,
  ) {
    return this.kinds.detail(req.entityReviewer, key);
  }

  @Post(':id/decision')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  decide(
    @Param('id', new ZodValidationPipe(workItemIdSchema)) key: WorkKey,
    @Body(new ZodValidationPipe(decideKindSchema, { required: ['note'] }))
    input: DecideKind,
    @Req() req: EntityReviewRequest,
  ) {
    return this.kinds.decide(req.entityReviewer, key, input);
  }
}
