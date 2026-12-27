import { Module } from '@nestjs/common';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { ContractDiscovery } from './contract-discovery';
import { TreasuryContractStore } from './treasury-contract.store';
import { TreasurySource } from './treasury-source';
import { TreasuryTrackingWorker } from './treasury-tracking.worker';

/** On-chain treasury tracking: docs/specs/864-treasury-tracking.md. */
@Module({
  imports: [BlockfrostModule],
  providers: [
    ContractDiscovery,
    TreasuryContractStore,
    TreasurySource,
    TreasuryTrackingWorker,
  ],
})
export class TreasuryTrackingModule {}
