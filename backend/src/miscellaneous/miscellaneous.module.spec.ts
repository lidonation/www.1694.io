import { RuntimeConfigModule } from '../runtime-config/runtime-config.module';
import { describe, expect, it } from 'vitest';
import { Global, Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { KoiosService } from 'src/koios/koios.service';
import { MiscellaneousModule } from './miscellaneous.module';
import { MiscellaneousService } from './miscellaneous.service';

@Global()
@Module({
  providers: [{ provide: getDataSourceToken('default'), useValue: {} }],
  exports: [getDataSourceToken('default')],
})
class StubDatabaseModule {}

// Mirrors AppModule's global config, HTTP and database providers.
describe('MiscellaneousModule', () => {
  it('resolves the metrics service with its Koios source', async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              CARDANO_NETWORK: 'preview',
              CARDANO_API_URL: 'https://gateway.test',
              CARDANO_API_PROJECT_ID: 'project',
            }),
          ],
        }),
        HttpModule.register({ global: true }),
        StubDatabaseModule,
        RuntimeConfigModule,
        MiscellaneousModule,
      ],
    }).compile();
    try {
      expect(module.get(MiscellaneousService)).toBeInstanceOf(
        MiscellaneousService,
      );
      expect(module.get(KoiosService)).toBeInstanceOf(KoiosService);
    } finally {
      await module.close();
    }
  });
});
