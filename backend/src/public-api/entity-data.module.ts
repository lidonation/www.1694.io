import { Module } from '@nestjs/common';
import { GatewaySurveys } from 'src/action-surveys/gateway-surveys';
import { CycleProposalsService } from 'src/actions-proposals/cycle-proposals.service';
import { EkklesiaResultsReader } from 'src/actions-proposals/ekklesia-results.reader';
import { SyncedProposalsReader } from 'src/actions-proposals/synced-proposals.reader';
import { EarlyTreasuryPaymentsService } from 'src/analytics/early-treasury-payments.service';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { MetadataFetcher } from 'src/drep/metadata-fetcher';
import { FundingGroupsService } from 'src/funding-groups/funding-groups.service';
import { ProjectApprovals } from 'src/treasury-contracts/project-approvals.service';
import { TrackedProjectsService } from 'src/treasury-contracts/tracked-projects.service';
import { PublicBudgetProposalsController } from './budget-proposals.controller';
import { BudgetProposals } from './budget-proposals.reader';
import { PublicEntitiesController } from './entities.controller';
import {
  PublicEntities,
  SiteLinks,
  StrictEntityAwards,
} from './entity-readers';
import { PublicFundingGroupsController } from './funding-groups.controller';
import { PublicChainModule } from './public-chain.module';
import { PublicSurveysController } from './surveys.controller';
import { PublicTreasuryController } from './treasury.controller';
import {
  PublicTreasuryProjectsController,
  StrictProjectApprovals,
} from './treasury-projects.controller';

/**
 * Entities, funding, the treasury and surveys. The app's own modules are not
 * loaded: they also bring claims, comments, sign-in and reads of private tables.
 */
@Module({
  imports: [PublicChainModule],
  controllers: [
    PublicEntitiesController,
    PublicFundingGroupsController,
    PublicBudgetProposalsController,
    PublicTreasuryController,
    PublicTreasuryProjectsController,
    PublicSurveysController,
  ],
  providers: [
    SiteLinks,
    PublicEntities,
    StrictEntityAwards,
    BudgetProposals,
    FundingGroupsService,
    SyncedProposalsReader,
    EkklesiaResultsReader,
    EarlyTreasuryPaymentsService,
    TrackedProjectsService,
    { provide: ProjectApprovals, useClass: StrictProjectApprovals },
    {
      provide: CycleProposalsService,
      inject: [FundingGroupsService, SyncedProposalsReader],
      // Without the parts that read comments, vendor payments or the voters.
      useFactory: (
        groups: FundingGroupsService,
        upstream: SyncedProposalsReader,
      ) => new CycleProposalsService(groups, undefined, upstream),
    },
    {
      provide: GatewaySurveys,
      inject: [BlockfrostService, MetadataFetcher],
      useFactory: (chain: BlockfrostService, fetcher: MetadataFetcher) =>
        new GatewaySurveys(chain, fetcher),
    },
  ],
})
export class PublicEntityDataModule {}
