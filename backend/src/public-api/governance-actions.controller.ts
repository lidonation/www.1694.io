import { Controller } from '@nestjs/common';
import {
  actionFacts,
  epochPoint,
  findAction,
} from 'src/governance-actions/action-facts';
import type { GovernanceActionRecord } from 'src/governance-actions/governance-action-record.types';
import { GovernanceActionsService } from 'src/governance-actions/governance-actions.service';
import type { GovernanceActionListRow } from 'src/governance-actions/governance-actions.types';
import { GatewayActions } from 'src/governance/gateway-actions';
import { GatewayVotes } from 'src/governance/gateway-votes';
import { GovernanceService } from 'src/governance/governance.service';
import { isoDate } from 'src/governance-actions/governance-action-freshness';
import { ProposalVotesService } from 'src/proposals/proposal-votes.service';
import type { RouteAnswer, RouteInput } from './contract';
import {
  getGovernanceAction,
  listGovernanceActions,
  listGovernanceActionVotes,
} from './governance-actions.routes';
import { Input, PublicRoute } from './public-route';
import { gatewayFreshness, unavailable } from './strict-gateway';

/** Set on a tally when the committee or the epoch's rules could not be read. */
const UNREAD = [
  'committee_membership_unavailable',
  'protocol_version_unavailable',
];

const VOTE_LISTS = {
  drep: 'dreps',
  spo: 'pools',
  committee: 'committee',
} as const;

@Controller()
export class PublicGovernanceActionsController {
  constructor(
    private readonly actions: GovernanceActionsService,
    private readonly governance: GovernanceService,
    private readonly gateway: GatewayActions,
    private readonly votes: GatewayVotes,
    private readonly voters: ProposalVotesService,
  ) {}

  @PublicRoute(listGovernanceActions)
  async list(
    @Input() input: RouteInput<typeof listGovernanceActions>,
  ): Promise<RouteAnswer<typeof listGovernanceActions>> {
    const page = await this.actions.list(input);
    return {
      data: page.data.map((row) => ({
        id: row.id,
        txHash: row.txHash,
        certIndex: row.certIndex,
        type: row.type,
        title: row.title,
        status: row.status,
        statusSince: { epoch: row.statusEpoch, date: row.statusDate },
        submitted: { epoch: row.submissionEpoch, date: row.submissionDate },
        withdrawalLovelace: withdrawalOf(row),
      })),
      page: {
        number: page.currentPage,
        size: page.itemsPerPage,
        totalItems: page.totalItems,
        totalPages: page.totalPages,
      },
      freshness: page,
    };
  }

  @PublicRoute(getGovernanceAction)
  async read(
    @Input() { id }: RouteInput<typeof getGovernanceAction>,
  ): Promise<RouteAnswer<typeof getGovernanceAction>> {
    const found = await findAction(id, this.governance, this.gateway);
    const { action } = found;
    // The changed parameters decide who votes and the thresholds. The tally goes on
    // without them, so a failed read must stop here. It then reads them from the cache.
    if (action.type === 'parameter-change')
      await this.gateway.description(action);
    const tallies = await this.votes.tallies([action.id], {
      includeCommitteeNonVoters: true,
      includeUnavailable: true,
    });
    const tally = tallies.get(action.id);
    if (
      !tally ||
      tally.tallies.some(({ availability }) =>
        availability.some((reason) => UNREAD.includes(reason)),
      )
    )
      throw unavailable('Votes');
    const { lifecycle, votes, anchor, ...facts } = actionFacts(found, tally);
    // Voting closed, but the chain can still ratify it. The site says expired.
    const undecided =
      facts.status === 'expired' && action.expired_epoch === null;
    return {
      data: {
        id: facts.id,
        txHash: action.tx_hash,
        certIndex: action.cert_index,
        type: facts.type,
        title: facts.title,
        status: undecided ? 'pending' : facts.status,
        submitted: lifecycle.submission,
        withdrawalLovelace: action.withdrawal_total_lovelace,
        lastVotingEpoch: epochPoint(action, action.expiration_epoch, 'end'),
        ratified: lifecycle.ratification,
        enacted: lifecycle.enactment,
        expired: undecided ? null : lifecycle.expiry,
        dropped: epochPoint(action, action.dropped_epoch),
        depositLovelace: action.deposit_lovelace,
        votes: {
          state:
            tally.tallyState === 'unavailable' ? 'unknown' : tally.tallyState,
          epoch: votes.evaluationEpoch,
          bootstrapPhase: votes.bootstrapPhase,
          bodies: bodiesOf(votes),
        },
        document: { ...anchor, state: documentState(anchor) },
      },
      freshness: facts,
    };
  }

  @PublicRoute(listGovernanceActionVotes)
  async listVotes(
    @Input()
    {
      id,
      body,
      vote,
      sort,
      page,
      pageSize,
    }: RouteInput<typeof listGovernanceActionVotes>,
  ): Promise<RouteAnswer<typeof listGovernanceActionVotes>> {
    const [list, freshness] = await Promise.all([
      this.voters.list(id, {
        body: VOTE_LISTS[body],
        vote,
        sort,
        page,
        pageSize,
        q: '',
      }),
      gatewayFreshness(this.gateway, this.governance),
    ]);
    // An unreadable committee is not one without members.
    if (body === 'committee' && list.committeeState === 'unavailable')
      throw unavailable('Committee');
    return {
      data: list.items.map((item) => ({
        voterId: item.voterId,
        name: item.name,
        ticker: item.ticker,
        vote: item.vote ?? 'did-not-vote',
        votingPowerLovelace: item.votingPowerLovelace,
        voted: item.vote && { epoch: item.epoch, date: isoDate(item.date) },
        txHash: item.txHash,
        rationale: item.rationale,
        replaced: item.replacedVote,
      })),
      page: {
        number: page,
        size: pageSize,
        totalItems: list.meta.totalItems,
        totalPages: list.meta.totalPages,
      },
      freshness,
    };
  }
}

/** The list leaves an amount out when it cannot read it; `/v1` says so instead. */
function withdrawalOf({
  type,
  withdrawalTotalLovelace,
}: GovernanceActionListRow): string | null {
  if (type === 'treasury-withdrawal' && withdrawalTotalLovelace === null)
    throw unavailable('Withdrawal total');
  return withdrawalTotalLovelace;
}

/**
 * Ballots of each body next to its result. `cast` leaves out committee members
 * who no longer had a seat, as the site does; `tallies` count them.
 */
function bodiesOf({
  cast,
  tallies,
}: Pick<GovernanceActionRecord['votes'], 'cast' | 'tallies'>) {
  return cast.map((votes) => {
    const result = tallies.find(({ body }) => body === votes.body);
    return {
      body: votes.body,
      yes: votes.yes,
      no: votes.no,
      abstain: votes.abstain,
      didNotVote: votes.didNotVote,
      yesLovelace: votes.yesStakeLovelace,
      noLovelace: votes.noStakeLovelace,
      abstainLovelace: votes.abstainStakeLovelace,
      didNotVoteLovelace: votes.didNotVoteStakeLovelace,
      yesPercent: result?.yesPercentage ?? null,
      thresholdPercent: result?.threshold ?? null,
    };
  });
}

function documentState({ url, state }: GovernanceActionRecord['anchor']) {
  if (state === 'match') return 'verified' as const;
  if (state === 'mismatch') return 'mismatch' as const;
  return url ? ('unavailable' as const) : ('none' as const);
}
