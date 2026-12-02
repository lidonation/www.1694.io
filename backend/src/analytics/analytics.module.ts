import { Module } from '@nestjs/common';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { DRepAnalyticsService } from './drep-analytics.service';

@Module({
  imports: [BlockfrostModule],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, DRepAnalyticsService],
})
export class AnalyticsModule {}
