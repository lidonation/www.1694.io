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
import { routeId, ZodValidationPipe } from '../common/validation';
import {
  decideMatchSchema,
  decideVendorSchema,
  matchReviewPageSchema,
  type DecideMatch,
  type DecideVendor,
  type MatchReviewPageQuery,
} from './match-review.contract';
import { MatchReviewService } from './match-review.service';

@Controller('entity-review/treasury-matches')
@UseGuards(EntityReviewerGuard)
export class MatchReviewController {
  constructor(private readonly matches: MatchReviewService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @Query(new ZodValidationPipe(matchReviewPageSchema))
    page: MatchReviewPageQuery,
    @Req() req: EntityReviewRequest,
  ) {
    return this.matches.list(req.entityReviewer, page);
  }

  @Get(':actionId')
  @Header('Cache-Control', 'no-store')
  detail(
    @Param('actionId', new ZodValidationPipe(routeId)) actionId: string,
    @Req() req: EntityReviewRequest,
  ) {
    return this.matches.detail(req.entityReviewer, actionId);
  }

  @Post(':actionId/decision')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  decide(
    @Param('actionId', new ZodValidationPipe(routeId)) actionId: string,
    @Body(new ZodValidationPipe(decideMatchSchema, { required: ['evidence'] }))
    input: DecideMatch,
    @Req() req: EntityReviewRequest,
  ) {
    return this.matches.decide(req.entityReviewer, actionId, input);
  }

  @Post(':actionId/vendor')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  decideVendor(
    @Param('actionId', new ZodValidationPipe(routeId)) actionId: string,
    @Body(new ZodValidationPipe(decideVendorSchema, { required: ['evidence'] }))
    input: DecideVendor,
    @Req() req: EntityReviewRequest,
  ) {
    return this.matches.decideVendor(req.entityReviewer, actionId, input);
  }
}
