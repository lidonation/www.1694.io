import { bech32 } from 'bech32';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ActionSurveysService } from '../../action-surveys/action-surveys.service';
import type { VotingCenterRole } from '../../auth/governance-session.contract';
import { committeeHotKey } from '../../auth/role-credential';
import { canonicalActionId } from '../../governance/action-id';
import { drepIdAliases } from '../../governance/timeline-aliases';
import { BlockfrostService } from '../../blockfrost/blockfrost.service';
import {
  projectNetworkSentiment,
  projectPoolSentiment,
} from '../action-sentiment';
import { sentimentAssignments } from './assignments';
import {
  gatewayVote,
  publicSentimentCapture,
  sentimentCapture,
} from './contract';
import type { Choice } from '../drep-queue.contract';

export const unavailable = () =>
  new ServiceUnavailableException('Action sentiment unavailable');

@Injectable()
export class SentimentReadService {
  constructor(
    private readonly chain: BlockfrostService,
    private readonly surveys: ActionSurveysService,
    private readonly config: ConfigService,
  ) {}

  async readNetwork(action: string) {
    if (this.config.get('ACTION_SENTIMENT_READ_ENABLED') !== 'true')
      throw unavailable();
    const [hash, index] = action.split('#');
    try {
      const assignments = await sentimentAssignments(
        this.surveys.source(),
        action,
      );
      const answer = await this.chain.readGatewayGovernance<unknown>(
        `proposals/${hash}/${index}/sentiment`,
        {
          assignments: assignments.encoded,
          assignments_hash: assignments.hash,
        },
      );
      const capture = publicSentimentCapture.parse(answer.data);
      if (
        capture.action !== action ||
        capture.assignmentsHash !== assignments.hash ||
        capture.poolId !== null
      )
        throw unavailable();
      if (capture.state === 'no_survey') return { action, network: null };
      if (
        capture.pool !== null ||
        capture.poolHistory.length !== 0 ||
        capture.network.epoch > answer.epoch
      )
        throw unavailable();
      if (capture.state === 'partial') {
        const { otherRespondents, votingBodyAnswers } = capture.network;
        return {
          action,
          network: {
            state: 'partial' as const,
            epoch: capture.network.epoch,
            counts: capture.network.counts,
            stakeLovelace: capture.network.stakeLovelace,
            trend: capture.networkHistory,
            ...(otherRespondents !== undefined &&
              votingBodyAnswers !== undefined && {
                notCounted: {
                  walletsWithoutDrep: otherRespondents,
                  votingBodyAnswers,
                },
              }),
          },
        };
      }
      return {
        action,
        network: projectNetworkSentiment(
          capture.network,
          capture.networkHistory,
          null,
        ),
      };
    } catch {
      throw unavailable();
    }
  }

  async read(
    action: string,
    session: { role: VotingCenterRole; credential: string },
    knownVote?: Promise<Choice | null>,
  ) {
    if (this.config.get('ACTION_SENTIMENT_READ_ENABLED') !== 'true')
      throw unavailable();
    const [hash, index] = action.split('#');
    const path = `proposals/${hash}/${index}/sentiment`;
    const { role, credential } = session;
    const poolId = role === 'spo' ? credential : null;
    try {
      const assignments = await sentimentAssignments(
        this.surveys.source(),
        action,
      );
      const answer = await this.chain.readGatewayGovernance<unknown>(path, {
        assignments: assignments.encoded,
        assignments_hash: assignments.hash,
        ...(poolId === null ? {} : { pool: poolId }),
      });
      const capture = sentimentCapture.parse(answer.data);
      if (
        capture.action !== action ||
        capture.assignmentsHash !== assignments.hash ||
        capture.poolId !== poolId
      )
        throw unavailable();
      if (capture.state === 'no_survey')
        return { action, network: null, pool: null };
      if (
        (poolId !== null) !== (capture.pool !== null) ||
        (capture.pool === null && capture.poolHistory.length !== 0) ||
        (capture.pool !== null &&
          capture.pool.epoch !== capture.network.epoch) ||
        capture.network.epoch > answer.epoch
      )
        throw unavailable();
      const vote =
        role === 'delegator'
          ? null
          : await (knownVote ?? this.vote(action, role, credential));
      return {
        action,
        network: projectNetworkSentiment(
          capture.network,
          capture.networkHistory,
          vote,
        ),
        pool: capture.pool
          ? projectPoolSentiment(capture.pool, capture.poolHistory, vote)
          : null,
      };
    } catch {
      throw unavailable();
    }
  }

  async vote(
    action: string,
    role: Exclude<VotingCenterRole, 'delegator'>,
    credential: string,
  ) {
    const proposal = canonicalActionId(action);
    const voterRole = role === 'committee' ? 'constitutional_committee' : role;
    const voter = gatewayVoter(role, credential);
    const answer = await this.chain.readGatewayGovernance<unknown>('votes', {
      proposal,
      voter_role: voterRole,
      voter,
      order: 'desc',
      limit: 1,
    });
    const [result] = gatewayVote.parse(answer.data);
    if (!result) {
      if (answer.next_cursor !== null) throw unavailable();
      return null;
    }
    if (
      result.proposal_id !== proposal ||
      result.voter_role !== voterRole ||
      gatewayVoter(role, result.voter) !== voter
    )
      throw unavailable();
    return result.counted ? result.vote : null;
  }
}

function gatewayVoter(
  role: Exclude<VotingCenterRole, 'delegator'>,
  value: string,
) {
  if (role === 'committee') {
    const key = committeeHotKey(value);
    if (!key) throw unavailable();
    return bech32.encode(
      'cc_hot',
      bech32.toWords(
        Buffer.concat([
          Buffer.from([key.script ? 3 : 2]),
          Buffer.from(key.hash, 'hex'),
        ]),
      ),
    );
  }
  if (role === 'drep') {
    const canonical = drepIdAliases(value).find((alias) => {
      try {
        return bech32.fromWords(bech32.decode(alias).words).length === 29;
      } catch {
        return false;
      }
    });
    if (!canonical) throw unavailable();
    return canonical;
  }
  return value;
}
