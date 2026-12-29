import { Module } from '@nestjs/common';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { BalanceAlerts } from './balance-alerts';
import { ContractDiscovery } from './contract-discovery';
import { PacedBudget } from './provider-pace';
import { TransactionReader } from './transaction-reader';
import { TransactionSync } from './transaction-sync';
import { TreasuryContractStore } from './treasury-contract.store';
import { TreasuryLedgerStore } from './treasury-ledger.store';
import { TreasurySource } from './treasury-source';
import { TreasuryTrackingWorker } from './treasury-tracking.worker';

/** On-chain treasury tracking: docs/specs/864-treasury-tracking.md. */
@Module({
  imports: [BlockfrostModule],
  providers: [
    PacedBudget,
    BalanceAlerts,
    ContractDiscovery,
    TransactionReader,
    TransactionSync,
    TreasuryContractStore,
    TreasuryLedgerStore,
    TreasurySource,
    TreasuryTrackingWorker,
  ],
  exports: [TreasurySource],
})
export class TreasuryTrackingModule {}
