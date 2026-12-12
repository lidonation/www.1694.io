import {
  Body,
  Controller,
  Header,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import {
  EntityReviewerGuard,
  type EntityReviewRequest,
} from '../auth/guards/entity-reviewer.guard';
import type { SignedInRequest } from '../auth/session-cookie';
import { ZodValidationPipe } from '../common/validation';
import { entitySlugSchema } from '../entity-registry/entity-registry.schema';
import { reviewEntityParamsSchema } from '../entity-review/entity-review.contract';
import {
  claimIdSchema,
  removeManagerSchema,
  type RemoveManager,
} from './entity-claims.contract';
import { EntityManagersService } from './entity-managers.service';

/** A manager stops managing; anyone else gets the same 404 as an unknown profile. */
@Controller('entities/:slug/managers')
export class EntityManagersController {
  constructor(private readonly managers: EntityManagersService) {}

  @Post('me/leave')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  leave(
    @Param('slug', new ZodValidationPipe(entitySlugSchema)) slug: string,
    @Req() req: SignedInRequest,
  ) {
    return this.managers.leave(slug, req.user.stakeKey);
  }
}

/** Only a reviewer removes a manager, with a reason the removed manager reads (spec 18 decision 12). */
@Controller('entity-review/entities/:entityId/managers')
@UseGuards(EntityReviewerGuard)
export class EntityManagerReviewController {
  constructor(private readonly managers: EntityManagersService) {}

  @Post(':claimId/remove')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  remove(
    @Param(
      'entityId',
      new ZodValidationPipe(reviewEntityParamsSchema.shape.entityId),
    )
    entityId: string,
    @Param('claimId', new ZodValidationPipe(claimIdSchema)) claimId: string,
    @Body(new ZodValidationPipe(removeManagerSchema, { required: ['reason'] }))
    input: RemoveManager,
    @Req() req: EntityReviewRequest,
  ) {
    return this.managers.remove(entityId, claimId, req.entityReviewer, input);
  }
}
