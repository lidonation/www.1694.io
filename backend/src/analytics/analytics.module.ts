import { Module } from '@nestjs/common';
import { BlockfrostModule } from 'src/blockfrost/blockfrost.module';
import { AnalyticsController } from './analytics.controller';
import { DRepAnalyticsService } from './drep-analytics.service';

@Module({
  imports: [BlockfrostModule],
  controllers: [AnalyticsController],
  providers: [DRepAnalyticsService],
})
export class AnalyticsModule {}
