import {
  Controller,
  Get,
  Header,
  Param,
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
  reviewEntitiesQuerySchema,
  reviewEntitySlugSchema,
  type ReviewEntitiesQuery,
} from './entity-lookup.contract';
import { EntityLookupService } from './entity-lookup.service';

@Controller('entity-review/entities')
@UseGuards(EntityReviewerGuard)
export class EntityLookupController {
  constructor(private readonly lookup: EntityLookupService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  search(
    @Query(new ZodValidationPipe(reviewEntitiesQuerySchema))
    query: ReviewEntitiesQuery,
    @Req() req: EntityReviewRequest,
  ) {
    return this.lookup.search(req.entityReviewer, query);
  }

  @Get(':slug')
  @Header('Cache-Control', 'no-store')
  read(
    @Param('slug', new ZodValidationPipe(reviewEntitySlugSchema)) slug: string,
    @Req() req: EntityReviewRequest,
  ) {
    return this.lookup.read(req.entityReviewer, slug);
  }
}
