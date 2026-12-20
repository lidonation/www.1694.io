import { GrantTrackRecordReader } from '../funding-groups/grant-track-record.reader';
import { GovtoolBudgetArchiveService } from './govtool-budget-archive.service';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { AttachmentModule } from '../attachment/attachment.module';
import { ProposalRecordService } from './proposal-record.service';
import { ProposalsModule } from '../proposals/proposals.module';
import { CycleProposalsService } from './cycle-proposals.service';
import { SyncedProposalsReader } from './synced-proposals.reader';
import { FundingGroupsModule } from '../funding-groups/funding-groups.module';
import { BUDGET_POLL_REGISTRY } from './budget-registry.contract';
import { LocalBudgetPollRegistry } from './budget-poll-registry';
import { BudgetInteractionService } from './budget-interaction.service';
import { BudgetSnapshotsModule } from './budget-snapshots.module';
import { EkklesiaResultsReader } from './ekklesia-results.reader';
import { DrepBudgetBallotsController } from './drep-budget-ballots.controller';
import { BudgetBallotVotersController } from './budget-ballot-voters.controller';
import { Module } from '@nestjs/common';
import { ActionsProposalsService } from './actions-proposals.service';
import { ActionsProposalsController } from './actions-proposals.controller';

@Module({
  imports: [
    AttachmentModule,
    BlockfrostModule,
    FundingGroupsModule,
    ProposalsModule,
    BudgetSnapshotsModule,
  ],
  controllers: [
    ActionsProposalsController,
    DrepBudgetBallotsController,
    BudgetBallotVotersController,
  ],
  providers: [
    GrantTrackRecordReader,
    ActionsProposalsService,
    GovtoolBudgetArchiveService,
    ProposalRecordService,
    CycleProposalsService,
    SyncedProposalsReader,
    EkklesiaResultsReader,
    BudgetInteractionService,
    LocalBudgetPollRegistry,
    { provide: BUDGET_POLL_REGISTRY, useExisting: LocalBudgetPollRegistry },
  ],
})
export class ActionsProposalsModule {}
