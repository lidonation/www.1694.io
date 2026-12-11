import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import {
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { cachedChainEpoch } from 'src/governance/profile-metrics';
import { committeeReadNetwork } from 'src/governance/committee-epoch';
import { validateCommitteeSnapshot } from 'src/common/committee-epoch.types';
import { loadGatewayCommittees } from 'src/governance/committee-gateway';
import {
  GatewayActions,
  type GatewayAction,
} from 'src/governance/gateway-actions';
import {
  GatewayVotes,
  type GatewayVoter,
  type VoteCounts,
  type VoterRole,
  type VotersPage,
} from 'src/governance/gateway-votes';
import { canonicalActionId, resolveActionId } from 'src/governance/action-id';
import { gatewayFailureReason } from 'src/governance/gateway-failure';
import type { ProposalVotesQuery } from './proposal-votes.schemas';
import { committeeVotesSql } from './proposal-votes.sql';

export { canonicalActionId, resolveActionId };

const ROLE: Record<ProposalVotesQuery['body'], VoterRole> = {
  dreps: 'drep',
  pools: 'spo',
  committee: 'constitutional_committee',
};

type Count = VoteCounts & { didNotVote: number };
type Member = ReturnType<typeof memberRow>;
type Vote = GatewayVoter['vote'];
/** One row of the votes list; a seated committee member who did not vote has no vote. */
type ActionVoteItem = {
  voterId: string;
  name: string | null;
  ticker: string | null;
  isScript: boolean | null;
  vote: Vote | null;
  votingPowerLovelace: string | null;
  powerEpoch: number | null;
  powerSource: 'stored_vote' | null;
  epoch: number | null;
  date: string | null;
  txHash: string | null;
  rationale: { url: string; hash: string | null } | null;
  replacedVote: { vote: Vote; epoch: number } | null;
};

const counted = (counts: VoteCounts): Count => ({ ...counts, didNotVote: 0 });

/** A DRep's script flag from its ID when the gateway row carries none. */
function drepScript(voter: string): boolean | null {
  try {
    const drep = DRep.from_bech32(voter);
    try {
      const value = drep.to_js_value();
      return typeof value !== 'string' && 'ScriptHash' in value;
    } finally {
      drep.free();
    }
  } catch {
    return null;
  }
}

function item(row: GatewayVoter): ActionVoteItem {
  const power = row.voting_power;
  let isScript: boolean | null = null;
  if (row.voter_role === 'drep')
    isScript = row.voter_has_script ?? drepScript(row.voter);
  return {
    voterId: row.voter,
    name: row.name || null,
    ticker: row.ticker || null,
    isScript,
    vote: row.vote,
    votingPowerLovelace: power,
    powerEpoch: power === null ? null : row.power_epoch,
    powerSource: power === null ? null : 'stored_vote',
    epoch: row.epoch,
    date: row.block_time,
    txHash: row.tx_hash,
    rationale:
      row.anchor_url === null
        ? null
        : { url: row.anchor_url, hash: row.anchor_hash },
    replacedVote: row.replaced,
  };
}

/**
 * A seated member's latest vote across the hot credentials it has used, and
 * the vote that one replaced: the credential's own earlier vote, or the latest
 * vote of a credential it rotated away from, whichever was cast later.
 */
function memberRow(cold: string, voters: GatewayVoter[]) {
  const [latest, ...older] = [...voters].sort(
    (a, b) => Date.parse(b.block_time) - Date.parse(a.block_time),
  );
  let replaced = latest?.replaced ?? null;
  const rotated = older[0];
  if (rotated && (!replaced || rotated.epoch >= replaced.epoch))
    replaced = { vote: rotated.vote, epoch: rotated.epoch };
  return {
    voter: cold,
    vote: latest?.vote ?? null,
    block_time: latest?.block_time ?? null,
    vote_epoch: latest?.epoch ?? null,
    tx_hash: latest?.tx_hash ?? null,
    anchor_url: latest?.anchor_url ?? null,
    anchor_hash: latest?.anchor_hash ?? null,
    replaced,
  };
}

function memberCounts(members: Member[]): Count {
  const counts = { yes: 0, no: 0, abstain: 0, didNotVote: 0 };
  for (const { vote } of members) counts[vote ?? 'didNotVote']++;
  return counts;
}

@Injectable()
export class ProposalVotesService {
  private readonly logger = new Logger(ProposalVotesService.name);

  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly chain: BlockfrostService,
    private readonly gateway: GatewayActions,
    private readonly votes: GatewayVotes,
  ) {}

  /**
   * One page of an action's voters. DRep and pool pages are the gateway's own
   * numbered pages; the committee tab is built here from one committee page,
   * because seated non-voters and member names are not on the gateway.
   */
  async list(input: string, query: ProposalVotesQuery) {
    const ref = resolveActionId(input);
    const action = (await this.gateway.findWithPoint(ref))?.action;
    if (!action) throw new NotFoundException('Governance action not found');
    const read =
      query.body === 'committee'
        ? null
        : this.votes
            .actionVoters(action, {
              role: ROLE[query.body],
              vote: query.vote,
              q: query.q,
              sort: query.sort,
              page: query.page,
              limit: query.pageSize,
            })
            .catch((error: unknown) => {
              // The counts and committee reads are cached and warn in
              // GatewayVotes; this page is not, so its failure is logged here.
              this.logger.warn(
                `Action votes unavailable for ${action.id} (${gatewayFailureReason(error)})`,
              );
              throw error;
            });
    // An unfiltered page already counts its own tab.
    const filtered = query.vote !== undefined || query.q !== '';
    const tab = (body: 'dreps' | 'pools') =>
      query.body === body && !filtered
        ? read.then((page) => page.counts)
        : this.votes.voterCounts(action, ROLE[body]);
    let page: VotersPage | null;
    let dreps: VoteCounts;
    let pools: VoteCounts;
    let committeeVoters: GatewayVoter[];
    try {
      [page, dreps, pools, committeeVoters] = await Promise.all([
        read,
        tab('dreps'),
        tab('pools'),
        this.votes.committeeVoters(action),
      ]);
    } catch {
      throw new ServiceUnavailableException(
        'The Cardano gateway could not read the action votes.',
      );
    }
    const committee = await this.committee(action, committeeVoters);
    const result = page
      ? { total: page.total, items: page.rows.map(item) }
      : await this.committeePage(committee, query);
    return {
      id: action.id,
      canonicalId: canonicalActionId(ref),
      items: result.items,
      meta: {
        totalItems: result.total,
        currentPage: query.page,
        itemsPerPage: query.pageSize,
        totalPages: Math.ceil(result.total / query.pageSize),
      },
      counts: {
        dreps: counted(dreps),
        pools: counted(pools),
        committee: committee && memberCounts(committee.members),
      },
      committeeState: committee ? 'available' : 'unavailable',
    };
  }

  /** The members seated when the action was decided, or null while the registry cannot say. */
  private async committee(action: GatewayAction, voters: GatewayVoter[]) {
    const closures = [
      action.ratified_epoch,
      action.dropped_epoch,
      action.expired_epoch,
    ].filter((e): e is number => e !== null);
    let epoch: number | null;
    if (closures.length) epoch = Math.min(...closures);
    else if (action.enacted_epoch !== null) epoch = action.enacted_epoch - 1;
    else epoch = await cachedChainEpoch(this.chain);
    const network = committeeReadNetwork();
    if (!network || epoch === null) return null;
    const snapshots = [
      ...(
        await loadGatewayCommittees(
          this.chain,
          network,
          [epoch],
          voters.map((v) => ({ vote_epoch: v.epoch })),
        )
      ).values(),
    ];
    try {
      if (snapshots.length !== 1) throw new Error();
      const snapshot = validateCommitteeSnapshot(snapshots[0], network);
      if (snapshot.epochNo !== epoch) throw new Error();
      const members = snapshot.members
        .filter((m) => !m.resigned && m.expirationEpoch >= epoch)
        .map((m) => {
          const keys = new Set([m.coldCredential, ...m.voterAliases]);
          return memberRow(
            m.coldCredential,
            voters.filter((v) => keys.has(v.voter)),
          );
        });
      return { network, epoch, members };
    } catch {
      /* An incomplete historical registry is not an empty committee. */
      return null;
    }
  }

  private async committeePage(
    committee: Awaited<ReturnType<ProposalVotesService['committee']>>,
    query: ProposalVotesQuery,
  ): Promise<{ total: number; items: ActionVoteItem[] }> {
    if (!committee) return { total: 0, items: [] };
    const [result] = await this.db.query<
      Array<{ total: number; items: ActionVoteItem[] }>
    >(committeeVotesSql(query.sort), [
      JSON.stringify(committee.members),
      committee.network,
      committee.epoch,
      query.vote ?? null,
      query.q,
      query.pageSize,
      (query.page - 1) * query.pageSize,
    ]);
    return result;
  }
}
