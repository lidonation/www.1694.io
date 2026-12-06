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
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { disputeClient } from './dispute-client';
import type { Request, Response } from 'express';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt.guard';
import {
  EntityReviewerGuard,
  type EntityReviewRequest,
} from '../auth/guards/entity-reviewer.guard';
import { ZodValidationPipe } from '../common/validation';
import {
  closeDisputeSchema,
  disputeBodySchema,
  disputeQueueSchema,
  disputeReferenceSchema,
  disputeSlugSchema,
  type DisputeInput,
  type DisputeQueue,
} from './entity-disputes.contract';
import {
  DisputeRateLimitException,
  EntityDisputesService,
} from './entity-disputes.service';

@Controller('entities/:slug/disputes')
export class EntityDisputesController {
  constructor(
    private readonly disputes: EntityDisputesService,
    private readonly config: ConfigService,
  ) {}
  @Post()
  @UseGuards(OptionalJwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  async submit(
    @Param('slug', new ZodValidationPipe(disputeSlugSchema)) slug: string,
    @Body(new ZodValidationPipe(disputeBodySchema)) input: DisputeInput,
    @Req() req: Request & { user?: { stakeKey: string } },
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      return await this.disputes.submit(
        slug,
        input,
        disputeClient(
          req,
          this.config.get<string>('ENTITY_DISPUTE_TRUSTED_PROXIES'),
        ),
        req.user?.stakeKey,
      );
    } catch (error) {
      if (error instanceof DisputeRateLimitException)
        res.setHeader('Retry-After', error.retryAfterSeconds);
      throw error;
    }
  }
}

@Controller('entity-review/disputes')
@UseGuards(EntityReviewerGuard)
export class EntityDisputeReviewController {
  constructor(private readonly disputes: EntityDisputesService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @Query(new ZodValidationPipe(disputeQueueSchema)) page: DisputeQueue,
    @Req() req: EntityReviewRequest,
  ) {
    return this.disputes.list(req.entityReviewer, page);
  }
  @Get(':reference')
  @Header('Cache-Control', 'no-store')
  open(
    @Param('reference', new ZodValidationPipe(disputeReferenceSchema))
    reference: string,
    @Req() req: EntityReviewRequest,
  ) {
    return this.disputes.open(reference, req.entityReviewer);
  }
  @Post(':reference/close')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  close(
    @Param('reference', new ZodValidationPipe(disputeReferenceSchema))
    reference: string,
    @Body(new ZodValidationPipe(closeDisputeSchema))
    input: { outcome: string; changed?: boolean },
    @Req() req: EntityReviewRequest,
  ) {
    return this.disputes.close(
      reference,
      input.outcome,
      req.entityReviewer,
      input.changed,
    );
  }
}
