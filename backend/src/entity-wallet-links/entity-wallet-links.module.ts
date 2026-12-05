import { MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { AuthModule } from '../auth/auth.module';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { EntityReviewModule } from '../entity-review/entity-review.module';
import {
  EntityWalletLinkReviewController,
  EntityWalletLinksController,
} from './entity-wallet-links.controller';
import { EntityWalletLinksService } from './entity-wallet-links.service';
import { WalletLinkChain } from './wallet-link-chain';

@Module({
  imports: [AuthModule, BlockfrostModule, EntityReviewModule],
  controllers: [EntityWalletLinksController, EntityWalletLinkReviewController],
  providers: [EntityWalletLinksService, WalletLinkChain],
})
export class EntityWalletLinksModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((_req: Request, res: Response, next: NextFunction) => {
        res.setHeader('Cache-Control', 'private, no-store');
        next();
      })
      .forRoutes(EntityWalletLinksController, EntityWalletLinkReviewController);
  }
}
