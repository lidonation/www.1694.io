import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { bech32 } from 'bech32';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { cachedChainEpoch } from 'src/governance/profile-metrics';
import {
  committeeReadNetwork,
  COMMITTEE_EPOCHS_SQL,
} from 'src/governance/committee-epoch';
import { validateCommitteeSnapshot } from 'src/common/committee-epoch.types';
import {
  committeeGatewayEnabled,
  COMMITTEE_VOTE_EPOCHS_SQL,
  loadGatewayCommittees,
} from 'src/governance/committee-gateway';
import type { ProposalVotesQuery } from './proposal-votes.schemas';
import { proposalVotesSql } from './proposal-votes.sql';

export function resolveActionId(input: string): string {
  if (/^[a-f\d]{64}(#\d{1,3})?$/i.test(input)) {
    const [hash, index = '0'] = input.split('#');
    if (Number(index) > 255)
      throw new BadRequestException('Invalid action index');
    return `${hash.toLowerCase()}#${Number(index)}`;
  }
  try {
    const value = bech32.decode(input, 128);
    const bytes = Buffer.from(bech32.fromWords(value.words));
    if (value.prefix !== 'gov_action' || bytes.length !== 33) throw new Error();
    return `${bytes.subarray(0, 32).toString('hex')}#${bytes[32]}`;
  } catch {
    throw new BadRequestException('Invalid governance action ID');
  }
}

/** CIP-129 ID for a resolved `<tx hash>#<index>` reference. */
export function canonicalActionId(ref: string): string {
  const [txHash, index] = ref.split('#');
  return bech32.encode(
    'gov_action',
    bech32.toWords(
      Buffer.concat([Buffer.from(txHash, 'hex'), Buffer.from([Number(index)])]),
    ),
    128,
  );
}

@Injectable()
export class ProposalVotesService {
  constructor(
    @InjectDataSource('default') private readonly db: DataSource,
    private readonly chain: BlockfrostService,
  ) {}

  async list(input: string, query: ProposalVotesQuery) {
    const resolvedId = resolveActionId(input);
    const [action] = await this.db.query<
      Array<{
        id: string;
        ratified_epoch: number | null;
        dropped_epoch: number | null;
        expired_epoch: number | null;
        enacted_epoch: number | null;
      }>
    >(
      `SELECT id,ratified_epoch,dropped_epoch,expired_epoch,enacted_epoch FROM proposals
        WHERE id=$1 OR (tx_hash=split_part($1,'#',1) AND cert_index=split_part($1,'#',2)::integer)`,
      [resolvedId],
    );
    if (!action) throw new NotFoundException('Governance action not found');
    const id = action.id;
    const canonicalId = canonicalActionId(resolvedId);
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
    let members: Array<{ voter: string; aliases: string[] }> = [];
    if (network && epoch !== null) {
      // COMMITTEE_GATEWAY: the same committee the tally reads, never the synced tables.
      const snapshots = committeeGatewayEnabled(this.chain)
        ? [
            ...(
              await loadGatewayCommittees(
                this.chain,
                network,
                [epoch],
                await this.db.query<Array<{ vote_epoch: number | null }>>(
                  COMMITTEE_VOTE_EPOCHS_SQL,
                  [id],
                ),
              )
            ).values(),
          ].map((snapshot) => ({ snapshot }))
        : await this.db.query<Array<{ snapshot: unknown }>>(
            COMMITTEE_EPOCHS_SQL,
            [[id], [epoch], network],
          );
      try {
        if (snapshots.length !== 1) throw new Error();
        const snapshot = validateCommitteeSnapshot(
          snapshots[0].snapshot,
          network,
        );
        if (snapshot.epochNo !== epoch) throw new Error();
        members = snapshot.members
          .filter((m) => !m.resigned && m.expirationEpoch >= epoch)
          .map((m) => ({ voter: m.coldCredential, aliases: m.voterAliases }));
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
      id,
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
