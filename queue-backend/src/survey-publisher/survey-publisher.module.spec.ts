import { HttpService } from '@nestjs/axios';
import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { expect, it } from 'vitest';
import { SurveyPublisherModule } from './survey-publisher.module';
import { SurveyPublisherWorker } from './survey-publisher.worker';

@Global()
@Module({
  providers: [
    { provide: getDataSourceToken('default'), useValue: {} },
    { provide: HttpService, useValue: {} },
  ],
  exports: [getDataSourceToken('default'), HttpService],
})
class AppServices {}

it('wires the publisher into its worker, which reports the run as the job result', async () => {
  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [
          () => ({
            CARDANO_API_URL: 'http://gateway/api/v0',
            CARDANO_API_PROJECT_ID: 'project',
          }),
        ],
      }),
      AppServices,
      SurveyPublisherModule,
    ],
  }).compile();
  await expect(module.get(SurveyPublisherWorker).process()).resolves.toEqual({
    skipped: 'no-wallet',
  });
  await module.close();
});
