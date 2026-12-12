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
import { reviewEntitySlugSchema } from './entity-lookup.contract';
import {
  mergeComparisonQuerySchema,
  mergeEntitiesSchema,
  type MergeComparisonQuery,
  type MergeEntities,
} from './entity-merge.contract';
import { EntityMergeService } from './entity-merge.service';

/** Spec 18 section 6.1: merging two entries of one organisation. There is no route to undo it. */
@Controller('entity-review/entities/:slug/merge')
@UseGuards(EntityReviewerGuard)
export class EntityMergeController {
  constructor(private readonly merges: EntityMergeService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  compare(
    @Param('slug', new ZodValidationPipe(reviewEntitySlugSchema)) slug: string,
    @Query(new ZodValidationPipe(mergeComparisonQuerySchema))
    query: MergeComparisonQuery,
    @Req() req: EntityReviewRequest,
  ) {
    return this.merges.compare(req.entityReviewer, slug, query.with);
  }

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  merge(
    @Param('slug', new ZodValidationPipe(reviewEntitySlugSchema)) slug: string,
    @Body(new ZodValidationPipe(mergeEntitiesSchema)) input: MergeEntities,
    @Req() req: EntityReviewRequest,
  ) {
    return this.merges.merge(req.entityReviewer, slug, input.into);
  }
}
