import { Module } from '@nestjs/common';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';
import { BlockfrostService } from '../blockfrost/blockfrost.service';
import { ActionSurveyReads } from '../governance-core/action-surveys/action-survey-reads';
import { GatewaySurveys } from '../action-surveys/shared/gateway-surveys';
import { MetadataFetcher } from '../action-surveys/shared/metadata-fetcher';
import {
  CHAIN_CACHE,
  GatewayActions,
} from '../governance-core/governance/gateway-actions';
import { RedisChainCache } from '../governance-core/governance/redis-chain-cache';
import { VotingCenterNotices } from '../governance-core/notifications/voting-center-notices';
import { DrepGatewayReads } from '../governance-core/voter/drep-gateway-reads';
import { DelegatedDrepVoteNotices } from './delegated-drep-vote-notices';
import { DRepDelegationNotices } from './drep-delegation-notices';
import { DRepEpochReports } from './drep-epoch-reports';
import { DRepReplyNotices } from './drep-reply-notices';
import { FollowedVoteNotices } from './followed-vote-notices';
import { GovernanceActionNotices } from './governance-action-notices';
import { NotificationCleanup } from './notification-cleanup';
import { VoteInboxNotices } from './vote-inbox-notices';
import { VoteLabels } from './vote-labels';

/** The jobs that decide who is told about a vote, reply, action, poll or delegation change (#811). */
@Module({
  imports: [BlockfrostModule],
  providers: [
    GatewayActions,
    MetadataFetcher,
    { provide: CHAIN_CACHE, useClass: RedisChainCache },
    {
      provide: GatewaySurveys,
      inject: [BlockfrostService, MetadataFetcher],
      useFactory: (chain: BlockfrostService, fetcher: MetadataFetcher) =>
        new GatewaySurveys(chain, fetcher),
    },
    ActionSurveyReads,
    DrepGatewayReads,
    VoteLabels,
    VotingCenterNotices,
    FollowedVoteNotices,
    DelegatedDrepVoteNotices,
    GovernanceActionNotices,
    DRepDelegationNotices,
    DRepEpochReports,
    DRepReplyNotices,
    VoteInboxNotices,
    NotificationCleanup,
  ],
})
export class NoticesModule {}
