import { MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { AuthModule } from '../auth/auth.module';
import { DonorNamesController } from './donor-names.controller';
import { DonorNamesService } from './donor-names.service';

@Module({
  imports: [AuthModule],
  controllers: [DonorNamesController],
  providers: [DonorNamesService],
})
export class DonorNamesModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((_req: Request, res: Response, next: NextFunction) => {
        res.setHeader('Cache-Control', 'private, no-store');
        next();
      })
      .forRoutes(DonorNamesController);
  }
}
