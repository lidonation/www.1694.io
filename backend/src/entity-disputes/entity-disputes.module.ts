import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EntityReviewModule } from '../entity-review/entity-review.module';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt.guard';
import {
  EntityDisputesController,
  EntityDisputeReviewController,
} from './entity-disputes.controller';
import { EntityDisputesService } from './entity-disputes.service';
@Module({
  imports: [ConfigModule, EntityReviewModule],
  controllers: [EntityDisputesController, EntityDisputeReviewController],
  providers: [EntityDisputesService, OptionalJwtAuthGuard],
})
export class EntityDisputesModule {}
