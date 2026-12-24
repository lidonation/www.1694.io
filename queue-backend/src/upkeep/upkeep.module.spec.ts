import { HttpService } from '@nestjs/axios';
import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { expect, it, vi } from 'vitest';
import { BudgetUploadRecovery } from './budget-upload-recovery';
import { ConstitutionTexts } from './constitution-texts';
import { DrepHandles } from './drep-handles';
import { DrepNames } from './drep-names';
import { InteractionRateCleanup } from './interaction-rate-cleanup';
import { TreasuryCache } from './treasury-cache';
import { UploadCleanup } from './upload-cleanup';
import { UpkeepModule } from './upkeep.module';

const db = { query: vi.fn(() => Promise.resolve([[], 3])) };

@Global()
@Module({
  providers: [
    { provide: getDataSourceToken('default'), useValue: db },
    { provide: DataSource, useValue: db },
    { provide: HttpService, useValue: {} },
  ],
  exports: [getDataSourceToken('default'), DataSource, HttpService],
})
class AppServices {}

it('wires every upkeep job', async () => {
  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [
          () => ({
            CARDANO_API_URL: 'http://gateway/api/v0',
            CARDANO_API_PROJECT_ID: 'project',
            CARDANO_NETWORK: 'preview',
          }),
        ],
      }),
      AppServices,
      UpkeepModule,
    ],
  }).compile();
  for (const job of [
    BudgetUploadRecovery,
    ConstitutionTexts,
    DrepNames,
    TreasuryCache,
    UploadCleanup,
  ])
    expect(module.get(job)).toBeInstanceOf(job);
  await expect(module.get(DrepHandles).process()).resolves.toEqual({
    skipped: 'switched-off',
  });
  await expect(module.get(InteractionRateCleanup).process()).resolves.toEqual({
    removed: 3,
  });
  await module.close();
});
