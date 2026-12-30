import {
  EntityTieRequestsController,
  ReviewActionTiesController,
} from './action-ties.controller';
import { ActionTiesService } from './action-ties.service';
import { WorkRequestsService } from './work-requests.service';
import { EntityAwardsModule } from '../entity-registry/entity-awards.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EntityReviewerPolicy } from '../auth/entity-reviewer.policy';
import { EntityReviewerGuard } from '../auth/guards/entity-reviewer.guard';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { DRepLinksController } from './drep-links.controller';
import { DRepLinksService } from './drep-links.service';
import { EntityLookupController } from './entity-lookup.controller';
import { EntityLookupService } from './entity-lookup.service';
import { EntityMergeController } from './entity-merge.controller';
import { EntityMergeService } from './entity-merge.service';
import { EntityReviewController } from './entity-review.controller';
import { EntityReviewService } from './entity-review.service';
import { EntityReviewWriter } from './entity-review.writer';
import { ReviewQueuesController } from './review-queues.controller';
import { ReviewQueuesService } from './review-queues.service';
import { MatchReviewController } from '../treasury-matches/match-review.controller';
import { MatchReviewService } from '../treasury-matches/match-review.service';

@Module({
  imports: [ConfigModule, GatewayActionsModule, EntityAwardsModule],
  controllers: [
    EntityTieRequestsController,
    ReviewActionTiesController,
    DRepLinksController,
    EntityReviewController,
    EntityLookupController,
    EntityMergeController,
    ReviewQueuesController,
    MatchReviewController,
  ],
  providers: [
    ActionTiesService,
    WorkRequestsService,
    DRepLinksService,
    EntityReviewerPolicy,
    EntityReviewerGuard,
    EntityReviewService,
    EntityLookupService,
    EntityMergeService,
    EntityReviewWriter,
    ReviewQueuesService,
    MatchReviewService,
  ],
  exports: [EntityReviewerGuard, EntityReviewerPolicy, EntityReviewWriter],
})
export class EntityReviewModule {}
