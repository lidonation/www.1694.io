import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import {
  Injectable,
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
import { GatewayActions } from 'src/governance/gateway-actions';
import {
  GatewayVotes,
  type GatewayVote,
  type VoterRole,
} from 'src/governance/gateway-votes';
import { canonicalActionId, resolveActionId } from 'src/governance/action-id';
import { drepIdAliasKey } from 'src/governance/drep-stake.util';
import type { ProposalVotesQuery } from './proposal-votes.schemas';
import { proposalVotesSql } from './proposal-votes.sql';

export { canonicalActionId, resolveActionId };

const ROLES: VoterRole[] = ['drep', 'spo', 'constitutional_committee'];

/** A voter's latest vote and the one it replaced, as the page query reads them. */
function voteRow(voter: string, history: GatewayVote[]) {
  const latest = history.at(-1);
  const replaced = history.at(-2);
  const key = drepIdAliasKey(voter);
  return {
    voter,
    voter_hash: key.startsWith('hex:') ? key.slice(4) : null,
    voter_role: latest?.voter_role ?? null,
    vote: latest?.vote ?? null,
    block_time: latest?.voted_at ?? null,
    vote_epoch: latest?.epoch ?? null,
    tx_hash: latest?.tx_hash ?? null,
    anchor_url: latest?.anchor_url ?? null,
    anchor_hash: latest?.anchor_hash ?? null,
    power: latest?.voting_power ?? null,
    power_epoch: latest?.power_epoch ?? null,
    script: latest?.voter_role === 'drep' ? latest.voter_has_script : null,
    replaced: replaced ? { vote: replaced.vote, epoch: replaced.epoch } : null,
  };
}

function byVoter(votes: GatewayVote[]) {
  const histories = new Map<string, GatewayVote[]>();
  for (const vote of votes) {
    const history = histories.get(vote.voter) ?? [];
    history.push(vote);
    histories.set(vote.voter, history);
  }
  return [...histories].map(([voter, history]) => voteRow(voter, history));
}

@Injectable()
export class ProposalVotesService {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly chain: BlockfrostService,
    private readonly gateway: GatewayActions,
    private readonly votes: GatewayVotes,
  ) {}

  async list(input: string, query: ProposalVotesQuery) {
    const ref = resolveActionId(input);
    const action = await this.gateway.find(ref);
    if (!action) throw new NotFoundException('Governance action not found');
    const id = action.id;
    const canonicalId = canonicalActionId(ref);
    // The public list needs latest/replaced rows, global sort and name search,
    // plus totals. A gateway votes page is raw chain events, not that result.
    // Tally counts apply to the ledger outcome, not all latest displayed votes.
    let cast: GatewayVote[][];
    try {
      cast = await Promise.all(
        ROLES.map((role) => this.votes.actionVotes(action, role)),
      );
    } catch {
      throw new ServiceUnavailableException(
        'The Cardano gateway could not read the action votes.',
      );
    }
    const [dreps, pools, committeeVotes] = cast;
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
    let committeeState: 'available' | 'unavailable' = 'unavailable';
    let members: ReturnType<typeof voteRow>[] = [];
    if (network && epoch !== null) {
      const snapshots = [
        ...(
          await loadGatewayCommittees(
            this.chain,
            network,
            [epoch],
            committeeVotes.map((v) => ({ vote_epoch: v.epoch })),
          )
        ).values(),
      ];
      try {
        if (snapshots.length !== 1) throw new Error();
        const snapshot = validateCommitteeSnapshot(snapshots[0], network);
        if (snapshot.epochNo !== epoch) throw new Error();
        members = snapshot.members
          .filter((m) => !m.resigned && m.expirationEpoch >= epoch)
          .map((m) => {
            const keys = new Set([m.coldCredential, ...m.voterAliases]);
            return voteRow(
              m.coldCredential,
              committeeVotes.filter((v) => keys.has(v.voter)),
            );
          });
        committeeState = 'available';
      } catch {
        /* An incomplete historical registry is not an empty committee. */
      }
    }
    const [result] = await this.db.query<
      Array<{
        total: number;
        items: Array<{
          voterId: string;
          isScript: boolean | null;
          [key: string]: unknown;
        }>;
        counts: Record<string, unknown>;
      }>
    >(proposalVotesSql(query.sort), [
      JSON.stringify([...byVoter(dreps), ...byVoter(pools)]),
      JSON.stringify(members),
      network ?? null,
      epoch,
      query.body,
      query.vote ?? null,
      query.q,
      query.pageSize,
      (query.page - 1) * query.pageSize,
    ]);
    const zero = { yes: 0, no: 0, abstain: 0, didNotVote: 0 };
    return {
      id,
      canonicalId,
      items: result.items.map((row) => {
        if (query.body !== 'dreps' || row.isScript !== null) return row;
        try {
          const drep = DRep.from_bech32(row.voterId);
          try {
            const value = drep.to_js_value();
            return {
              ...row,
              isScript: typeof value !== 'string' && 'ScriptHash' in value,
            };
          } finally {
            drep.free();
          }
        } catch {
          return row;
        }
      }),
      meta: {
        totalItems: result.total,
        currentPage: query.page,
        itemsPerPage: query.pageSize,
        totalPages: Math.ceil(result.total / query.pageSize),
      },
      counts: {
        dreps: result.counts.dreps ?? zero,
        pools: result.counts.pools ?? zero,
        committee:
          committeeState === 'available'
            ? (result.counts.committee ?? zero)
            : null,
      },
      committeeState,
    };
  }
}
