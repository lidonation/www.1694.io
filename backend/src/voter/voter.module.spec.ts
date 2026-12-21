import { ImpactAggregateStore } from './impact-aggregate-store';
import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { DrepModule } from '../drep/drep.module';
import { VoterModule } from './voter.module';
import { VoterService } from './voter.service';
import { DrepGatewayReads } from './drep-gateway-reads';
import { CHAIN_CACHE } from '../governance/gateway-actions';
import { OgImagesModule } from '../og-images/og-images.module';
import { VoterOgWatch } from '../og-images/voter-og.watch';
@Global()
@Module({
  providers: [{ provide: DataSource, useValue: { query: vi.fn() } }],
  exports: [DataSource],
})
class TestDatabaseModule {}
@Module({
  providers: [{ provide: VoterOgWatch, useValue: {} }],
  exports: [VoterOgWatch],
})
class TestOgImagesModule {}
describe('voter history dependency wiring', () => {
  it('provides history dependencies and shares the exported voter service with DRep consumers', async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        TestDatabaseModule,
        VoterModule,
      ],
    })
      .overrideModule(OgImagesModule)
      .useModule(TestOgImagesModule)
      .overrideProvider(BlockfrostService)
      .useValue({})
      .overrideProvider(CHAIN_CACHE)
      .useValue({ get: vi.fn(), set: vi.fn() })
      .compile();
    try {
      expect(module.get(ImpactAggregateStore)).toBeInstanceOf(
        ImpactAggregateStore,
      );
      expect(module.get(VoterService)).toBeInstanceOf(VoterService);
      expect(module.get(DrepGatewayReads)).toBeInstanceOf(DrepGatewayReads);
      expect(Reflect.getMetadata('imports', DrepModule) as unknown[]).toContain(
        VoterModule,
      );
      expect(
        Reflect.getMetadata('providers', DrepModule) as unknown[],
      ).not.toContain(VoterService);
    } finally {
      await module.close();
    }
  });
});
