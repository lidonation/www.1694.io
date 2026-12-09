import { GovernanceEpoch } from '../entities/governance/governance-epoch.entity';
import { ProposalWithdrawal } from '../entities/governance/proposal-withdrawal.entity';
import { GovernanceStakeEpoch } from '../entities/governance/governance-stake-epoch.entity';
import { GovernanceStakeEpochMember } from '../entities/governance/governance-stake-epoch-member.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GovernanceService } from './governance.service';
import { GatewayDRepTimeline } from './gateway-drep-timeline';
import { GatewayActionsModule } from './gateway-actions.module';
import { DrepTimelineEvent } from '../entities/governance/drep-timeline-event.entity';
import { Drep } from '../entities/governance/drep.entity';
import { DrepDelegator } from '../entities/governance/drep-delegator.entity';
import { Proposal } from '../entities/governance/proposal.entity';
import { ProposalMetadata } from '../entities/governance/proposal-metadata.entity';
import { ProposalVote } from '../entities/governance/proposal-vote.entity';

import { ConfigModule } from '@nestjs/config';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';

@Module({
  imports: [
    ConfigModule,
    BlockfrostModule,
    GatewayActionsModule,
    TypeOrmModule.forFeature(
      [
        DrepTimelineEvent,
        Drep,
        DrepDelegator,
        GovernanceStakeEpoch,
        GovernanceStakeEpochMember,
        Proposal,
        GovernanceEpoch,
        ProposalWithdrawal,
        ProposalMetadata,
        ProposalVote,
      ],
      'default',
    ),
  ],
  providers: [GovernanceService, GatewayDRepTimeline],
  exports: [GovernanceService, GatewayActionsModule],
})
export class GovernanceModule {}
