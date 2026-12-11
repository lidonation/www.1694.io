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
import {
  entityPageSchema,
  type EntityPageQuery,
} from '../entity-registry/entity-profile.contract';
import {
  claimIdSchema,
  decideEntityClaimSchema,
  type DecideEntityClaim,
} from './entity-claims.contract';
import { EntityClaimsService } from './entity-claims.service';

@Controller('entity-review/claims')
@UseGuards(EntityReviewerGuard)
export class EntityClaimReviewController {
  constructor(private readonly claims: EntityClaimsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Query(new ZodValidationPipe(entityPageSchema)) page: EntityPageQuery) {
    return this.claims.queue(page);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  read(@Param('id', new ZodValidationPipe(claimIdSchema)) id: string) {
    return this.claims.reviewRead(id);
  }

  @Post(':id/decide')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  decide(
    @Param('id', new ZodValidationPipe(claimIdSchema)) id: string,
    @Req() req: EntityReviewRequest,
    @Body(
      new ZodValidationPipe(decideEntityClaimSchema, { required: ['reason'] }),
    )
    input: DecideEntityClaim,
  ) {
    return this.claims.decide(id, req.entityReviewer, input);
  }
}
