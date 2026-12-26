import { Module } from '@nestjs/common';
import { MetadataFetcher } from '../action-surveys/shared/metadata-fetcher';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import {
  CHAIN_CACHE,
  GatewayActions,
} from '../governance-core/governance/gateway-actions';
import { RedisChainCache } from '../governance-core/governance/redis-chain-cache';
import { BudgetUploadRecovery } from './budget-upload-recovery';
import { ConstitutionTexts } from './constitution-texts';
import { DrepHandles } from './drep-handles';
import { DrepNames } from './drep-names';
import { InteractionRateCleanup } from './interaction-rate-cleanup';
import { HandleClient } from './shared/handles/handle-client';
import { HandleRequestQueue } from './shared/handles/handle-request-queue';
import { PrivateUploadStore } from './shared/uploads/private-upload.store';
import { TreasuryCache } from './treasury-cache';
import { UploadCleanup } from './upload-cleanup';

/** The refresh and clean-up jobs behind the API (#814, #815). */
@Module({
  imports: [BlockfrostModule],
  providers: [
    BudgetUploadRecovery,
    ConstitutionTexts,
    DrepHandles,
    DrepNames,
    GatewayActions,
    HandleClient,
    HandleRequestQueue,
    InteractionRateCleanup,
    MetadataFetcher,
    PrivateUploadStore,
    { provide: CHAIN_CACHE, useClass: RedisChainCache },
    TreasuryCache,
    UploadCleanup,
  ],
})
export class UpkeepModule {}
