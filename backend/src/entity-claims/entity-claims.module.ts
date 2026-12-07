import { MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import type { Request, Response, NextFunction } from 'express';
import { EntityReviewModule } from '../entity-review/entity-review.module';
import { ClaimMailService } from './claim-mail.service';
import { EntityClaimReviewController } from './entity-claim-review.controller';
import {
  EntityClaimsController,
  OwnEntityClaimsController,
} from './entity-claims.controller';
import { EntityClaimsService } from './entity-claims.service';
import {
  EntityManagerReviewController,
  EntityManagersController,
} from './entity-managers.controller';
import { EntityManagersService } from './entity-managers.service';

@Module({
  imports: [ConfigModule, EntityReviewModule],
  controllers: [
    EntityClaimsController,
    OwnEntityClaimsController,
    EntityClaimReviewController,
    EntityManagersController,
    EntityManagerReviewController,
  ],
  providers: [EntityClaimsService, EntityManagersService, ClaimMailService],
  exports: [EntityClaimsService],
})
export class EntityClaimsModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((_req: Request, res: Response, next: NextFunction) => {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');
        next();
      })
      .forRoutes(
        EntityClaimsController,
        OwnEntityClaimsController,
        EntityClaimReviewController,
        EntityManagersController,
        EntityManagerReviewController,
      );
  }
}
