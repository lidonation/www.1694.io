import { Inject, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { GatewaySurveys } from '../action-surveys/shared/gateway-surveys';
import { MetadataFetcher } from '../action-surveys/shared/metadata-fetcher';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { redisConnection } from '../common/redis-connection';
import { PRESENTATION_CIDS_REDIS, PresentationCids } from './presentation-cids';
import { PresentationUploader } from './presentation-uploader';
import { SurveyPublisher } from './survey-publisher';
import { SurveyPublisherWorker } from './survey-publisher.worker';

@Module({
  imports: [BlockfrostModule],
  providers: [
    MetadataFetcher,
    PresentationCids,
    PresentationUploader,
    SurveyPublisher,
    SurveyPublisherWorker,
    {
      provide: GatewaySurveys,
      inject: [BlockfrostService, MetadataFetcher],
      useFactory: (chain: BlockfrostService, fetcher: MetadataFetcher) =>
        new GatewaySurveys(chain, fetcher),
    },
    {
      provide: PRESENTATION_CIDS_REDIS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new Redis({
          ...redisConnection(config, 'cache'),
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          // Each command reports its own failure.
        }).on('error', () => undefined),
    },
  ],
})
export class SurveyPublisherModule implements OnModuleDestroy {
  constructor(@Inject(PRESENTATION_CIDS_REDIS) private readonly redis: Redis) {}

  onModuleDestroy() {
    this.redis.disconnect();
  }
}
