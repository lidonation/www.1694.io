import { GovernanceEpoch } from '../entities/governance/governance-epoch.entity';
import { ProposalWithdrawal } from '../entities/governance/proposal-withdrawal.entity';
import { GovernanceStakeEpoch } from '../entities/governance/governance-stake-epoch.entity';
import { GovernanceStakeEpochMember } from '../entities/governance/governance-stake-epoch-member.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GovernanceService } from './governance.service';
import { GovernanceMigrationService } from './governance-migration.service';
import { DrepTimelineEvent } from '../entities/governance/drep-timeline-event.entity';
import { Drep } from '../entities/governance/drep.entity';
import { DrepDelegator } from '../entities/governance/drep-delegator.entity';
import { CommitteeEpochState } from '../entities/governance/committee-epoch-state.entity';
import { CommitteeEpochMember } from '../entities/governance/committee-epoch-member.entity';
import { DrepEpochStake } from '../entities/governance/drep-epoch-stake.entity';
import { Proposal } from '../entities/governance/proposal.entity';
import { ProposalMetadata } from '../entities/governance/proposal-metadata.entity';
import { ProposalVote } from '../entities/governance/proposal-vote.entity';
import { SyncState } from '../entities/sync-state.entity';
import { ConfigModule } from '@nestjs/config';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature(
      [
        DrepTimelineEvent,
        Drep,
        DrepDelegator,
        DrepEpochStake,
        CommitteeEpochState,
        CommitteeEpochMember,
        GovernanceStakeEpoch,
        GovernanceStakeEpochMember,
        Proposal,
        GovernanceEpoch,
        ProposalWithdrawal,
        ProposalMetadata,
        ProposalVote,
        SyncState,
      ],
      'default',
    ),
  ],
  providers: [GovernanceService, GovernanceMigrationService],
  exports: [GovernanceService, GovernanceMigrationService],
})
export class GovernanceModule {}
