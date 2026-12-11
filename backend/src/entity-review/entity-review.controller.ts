import {
  Body,
  Controller,
  Delete,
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
import {
  entityPageSchema,
  type EntityPageQuery,
} from '../entity-registry/entity-profile.contract';
import {
  reviewEntityParamsSchema,
  reviewTieSchema,
  type ReviewTie,
} from './entity-review.contract';
import { EntityReviewService } from './entity-review.service';

@Controller('entity-review/entities/:entityId/ties')
@UseGuards(EntityReviewerGuard)
export class EntityReviewController {
  constructor(private readonly reviews: EntityReviewService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @Param(new ZodValidationPipe(reviewEntityParamsSchema))
    params: { entityId: string },
    @Query(new ZodValidationPipe(entityPageSchema)) page: EntityPageQuery,
    @Req() req: EntityReviewRequest,
  ) {
    return this.reviews.list(params.entityId, req.entityReviewer, page);
  }

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  add(
    @Param(new ZodValidationPipe(reviewEntityParamsSchema))
    params: { entityId: string },
    @Body(new ZodValidationPipe(reviewTieSchema)) tie: ReviewTie,
    @Req() req: EntityReviewRequest,
  ) {
    return this.reviews.add(params.entityId, tie, req.entityReviewer);
  }

  @Delete()
  @Header('Cache-Control', 'no-store')
  remove(
    @Param(new ZodValidationPipe(reviewEntityParamsSchema))
    params: { entityId: string },
    @Body(new ZodValidationPipe(reviewTieSchema)) tie: ReviewTie,
    @Req() req: EntityReviewRequest,
  ) {
    return this.reviews.remove(params.entityId, tie, req.entityReviewer);
  }
}
