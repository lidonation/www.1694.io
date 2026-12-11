import { Controller, Get, Header, Req, UseGuards } from '@nestjs/common';
import {
  EntityReviewerGuard,
  type EntityReviewRequest,
} from '../auth/guards/entity-reviewer.guard';
import { ReviewQueuesService } from './review-queues.service';

/** One call for the account menu and the queue column. */
@Controller('entity-review/queues')
@UseGuards(EntityReviewerGuard)
export class ReviewQueuesController {
  constructor(private readonly queues: ReviewQueuesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  counts(@Req() req: EntityReviewRequest) {
    return this.queues.counts(req.entityReviewer);
  }
}
