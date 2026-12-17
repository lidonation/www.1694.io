import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { EkklesiaClient } from './ekklesia.client';
import { EkklesiaRateLimit } from './ekklesia-rate-limit';
import { ProposalModuleClient } from './proposal-module.client';

@Module({
  imports: [ConfigModule],
  providers: [
    EkklesiaRateLimit,
    {
      provide: EkklesiaClient,
      inject: [ConfigService, EkklesiaRateLimit],
      useFactory: (config: ConfigService, pacing: EkklesiaRateLimit) =>
        new EkklesiaClient(config, pacing),
    },
    {
      provide: ProposalModuleClient,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => new ProposalModuleClient(config),
    },
  ],
  exports: [EkklesiaClient, ProposalModuleClient],
})
export class BudgetUpstreamModule {}
