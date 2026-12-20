import { Module } from '@nestjs/common';
import { RequestBudget } from './request-budget';
import { BlockfrostService } from './blockfrost.service';

@Module({
  providers: [BlockfrostService, RequestBudget],
  exports: [BlockfrostService, RequestBudget],
})
export class BlockfrostModule {}
