import { FundingDirectoryController } from './funding-directory.controller';
import { FundingDirectoryService } from './funding-directory.service';
import { BudgetSnapshotsModule } from '../actions-proposals/budget-snapshots.module';
import { Module } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { loadGovernanceTallies } from '../governance/governance-tally-source';
import { ProposalsModule } from '../proposals/proposals.module';
import { CycleMandateService } from './cycle-mandate.service';
import { CycleSummaryController } from './cycle-summary.controller';
import { VENDOR_CONTRACT_READER } from './cycle-summary.contract';
import { SnapshotVendorContracts } from './cycle-summary-evidence';
import {
  CycleSummaryService,
  MANDATE_TALLY_READER,
  type MandateTallyReader,
} from './cycle-summary.service';
import { FundingGroupsController } from './funding-groups.controller';
import { FundingGroupsService } from './funding-groups.service';
import { GroupDetailController } from './group-detail.controller';
import { GroupDetailService } from './group-detail.service';

@Module({
  imports: [BlockfrostModule, ProposalsModule, BudgetSnapshotsModule],
  controllers: [
    FundingDirectoryController,
    FundingGroupsController,
    CycleSummaryController,
    GroupDetailController,
  ],
  providers: [
    FundingGroupsService,
    FundingDirectoryService,
    GroupDetailService,
    CycleMandateService,
    CycleSummaryService,
    { provide: VENDOR_CONTRACT_READER, useClass: SnapshotVendorContracts },
    {
      provide: MANDATE_TALLY_READER,
      inject: [getDataSourceToken(), BlockfrostService],
      useFactory:
        (db: DataSource, chain: BlockfrostService): MandateTallyReader =>
        async (id) =>
          (await loadGovernanceTallies(db, chain, [id])).get(id),
    },
  ],
  exports: [FundingGroupsService, CycleMandateService],
})
export class FundingGroupsModule {}
