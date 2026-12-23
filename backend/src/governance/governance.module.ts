import { GovernanceEpoch } from '../entities/governance/governance-epoch.entity';
import { ProposalWithdrawal } from '../entities/governance/proposal-withdrawal.entity';
import { GovernanceStakeEpoch } from '../entities/governance/governance-stake-epoch.entity';
import { GovernanceStakeEpochMember } from '../entities/governance/governance-stake-epoch-member.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GovernanceService } from './governance.service';
import { BudgetBallotActivityReader } from '../actions-proposals/budget-ballot-activity';
import { GatewayDRepTimeline } from './gateway-drep-timeline';
import { GatewayDRepDelegations } from './gateway-drep-delegations';
import { GatewayActionsModule } from './gateway-actions.module';
import { Drep } from '../entities/governance/drep.entity';
import { DrepDelegator } from '../entities/governance/drep-delegator.entity';
import { Proposal } from '../entities/governance/proposal.entity';
import { ProposalMetadata } from '../entities/governance/proposal-metadata.entity';
import { ProposalVote } from '../entities/governance/proposal-vote.entity';

import { ConfigModule } from '@nestjs/config';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { DrepGatewayReads } from '../voter/drep-gateway-reads';
import { DrepNameIndex } from './drep-name-index';
import { MetadataFetcher } from '../drep/metadata-fetcher';

@Module({
  imports: [
    ConfigModule,
    BlockfrostModule,
    GatewayActionsModule,
    TypeOrmModule.forFeature(
      [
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
  providers: [
    GovernanceService,
    GatewayDRepTimeline,
    GatewayDRepDelegations,
    BudgetBallotActivityReader,
    MetadataFetcher,
    DrepNameIndex,
    DrepGatewayReads,
  ],
  exports: [GovernanceService, GatewayActionsModule],
})
export class GovernanceModule {}
