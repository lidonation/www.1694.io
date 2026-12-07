import {
  Body,
  Controller,
  Get,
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
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import type { SignedInRequest } from '../auth/session-cookie';
import { ZodValidationPipe } from '../common/validation';
import { reviewEntityParamsSchema } from './entity-review.contract';
import {
  decideTieRequestSchema,
  submitTieRequestSchema,
  tieRequestIdSchema,
  untieActionParamsSchema,
  untieActionSchema,
  type DecideTieRequest,
  type SubmitTieRequest,
  type UntieAction,
} from './action-ties.contract';
import { ActionTiesService } from './action-ties.service';

@Controller('entities/:slug/tie-requests')
@UseGuards(JwtAuthGuard)
export class EntityTieRequestsController {
  constructor(private readonly ties: ActionTiesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Param('slug') slug: string, @Req() req: SignedInRequest) {
    return this.ties.openForManager(slug, req.user.stakeKey);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  submit(
    @Param('slug') slug: string,
    @Req() req: SignedInRequest,
    @Body(new ZodValidationPipe(submitTieRequestSchema))
    input: SubmitTieRequest,
  ) {
    return this.ties.submit(slug, req.user.stakeKey, input);
  }
}

@Controller('entity-review')
@UseGuards(EntityReviewerGuard)
export class ReviewActionTiesController {
  constructor(private readonly ties: ActionTiesService) {}

  @Get('ties')
  @Header('Cache-Control', 'no-store')
  list(@Req() req: EntityReviewRequest) {
    return this.ties.list(req.entityReviewer);
  }

  @Get('ties/:id')
  @Header('Cache-Control', 'no-store')
  detail(
    @Param('id', new ZodValidationPipe(tieRequestIdSchema)) id: string,
    @Req() req: EntityReviewRequest,
  ) {
    return this.ties.detail(id, req.entityReviewer);
  }

  @Post('ties/:id/decision')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  decide(
    @Param('id', new ZodValidationPipe(tieRequestIdSchema)) id: string,
    @Body(
      new ZodValidationPipe(decideTieRequestSchema, { required: ['reason'] }),
    )
    input: DecideTieRequest,
    @Req() req: EntityReviewRequest,
  ) {
    return this.ties.decide(id, input, req.entityReviewer);
  }

  @Post('entities/:entityId/actions/:actionRef/untie')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  untie(
    @Param(new ZodValidationPipe(reviewEntityParamsSchema))
    params: { entityId: string },
    @Param(new ZodValidationPipe(untieActionParamsSchema))
    action: { actionRef: string },
    @Body(new ZodValidationPipe(untieActionSchema, { required: ['reason'] }))
    input: UntieAction,
    @Req() req: EntityReviewRequest,
  ) {
    return this.ties.untie(
      params.entityId,
      action.actionRef,
      input.reason,
      req.entityReviewer,
    );
  }
}
