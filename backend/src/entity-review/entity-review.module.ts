import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EntityReviewerPolicy } from '../auth/entity-reviewer.policy';
import { EntityReviewerGuard } from '../auth/guards/entity-reviewer.guard';
import { EntityReviewController } from './entity-review.controller';
import { EntityReviewService } from './entity-review.service';
import { EntityReviewWriter } from './entity-review.writer';

@Module({
  imports: [ConfigModule],
  controllers: [EntityReviewController],
  providers: [
    EntityReviewerPolicy,
    EntityReviewerGuard,
    EntityReviewService,
    EntityReviewWriter,
  ],
  exports: [EntityReviewerGuard, EntityReviewerPolicy, EntityReviewWriter],
})
export class EntityReviewModule {}
