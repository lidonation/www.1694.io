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
import { ChainHistoryStore } from './chain-history-store';
@Global()
@Module({
  providers: [{ provide: DataSource, useValue: { query: vi.fn() } }],
  exports: [DataSource],
})
class TestDatabaseModule {}
describe('voter history dependency wiring', () => {
  it('provides history dependencies and shares the exported voter service with DRep consumers', async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        TestDatabaseModule,
        VoterModule,
      ],
    })
      .overrideProvider(BlockfrostService)
      .useValue({})
      .compile();
    try {
      expect(module.get(ImpactAggregateStore)).toBeInstanceOf(
        ImpactAggregateStore,
      );
      expect(module.get(VoterService)).toBeInstanceOf(VoterService);
      expect(module.get(ChainHistoryStore)).toBeInstanceOf(ChainHistoryStore);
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
