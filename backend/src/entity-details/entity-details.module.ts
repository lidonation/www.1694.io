import { ConfigModule } from '@nestjs/config';
import { PrivateUploadStore } from '../attachment/private-upload.store';
import { EntityLogosService } from './entity-logos.service';
import { MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { EntityReviewModule } from '../entity-review/entity-review.module';
import { EntityDetailsService } from './entity-details.service';
import {
  EntityDetailsController,
  EntityDetailReviewController,
  EntityManagerGuard,
  EntityLogoController,
} from './entity-details.controller';
@Module({
  imports: [ConfigModule, EntityReviewModule],
  controllers: [
    EntityDetailsController,
    EntityDetailReviewController,
    EntityLogoController,
  ],
  providers: [
    EntityDetailsService,
    EntityManagerGuard,
    EntityLogosService,
    PrivateUploadStore,
  ],
})
export class EntityDetailsModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((_req: Request, res: Response, next: NextFunction) => {
        res.setHeader('Cache-Control', 'no-store');
        next();
      })
      .forRoutes(
        EntityDetailsController,
        EntityDetailReviewController,
        EntityLogoController,
      );
  }
}
