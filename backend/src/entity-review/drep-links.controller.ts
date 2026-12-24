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
import {
  EntityReviewerGuard,
  type EntityReviewRequest,
} from '../auth/guards/entity-reviewer.guard';
import { ZodValidationPipe } from '../common/validation';
import { untieActionSchema, type UntieAction } from './action-ties.contract';
import {
  linkDRepSchema,
  unlinkDRepParamsSchema,
  type LinkDRep,
} from './drep-links.contract';
import { DRepLinksService } from './drep-links.service';
import { reviewEntityParamsSchema } from './entity-review.contract';

@Controller('entity-review/entities/:entityId/dreps')
@UseGuards(EntityReviewerGuard)
export class DRepLinksController {
  constructor(private readonly links: DRepLinksService) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  link(
    @Param(new ZodValidationPipe(reviewEntityParamsSchema))
    params: { entityId: string },
    @Body(new ZodValidationPipe(linkDRepSchema)) input: LinkDRep,
    @Req() req: EntityReviewRequest,
  ) {
    return this.links.link(params.entityId, input, req.entityReviewer);
  }

  @Post(':drepId/unlink')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  unlink(
    @Param(new ZodValidationPipe(reviewEntityParamsSchema))
    params: { entityId: string },
    @Param(new ZodValidationPipe(unlinkDRepParamsSchema))
    drep: { drepId: string },
    @Body(new ZodValidationPipe(untieActionSchema, { required: ['reason'] }))
    input: UntieAction,
    @Req() req: EntityReviewRequest,
  ) {
    return this.links.unlink(
      params.entityId,
      drep.drepId,
      input.reason,
      req.entityReviewer,
    );
  }
}
