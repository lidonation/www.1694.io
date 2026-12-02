import { Module } from '@nestjs/common';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';

@Module({
  imports: [BlockfrostModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
