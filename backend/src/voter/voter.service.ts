import { ImpactAggregateStore } from './impact-aggregate-store';
import { unavailableAggregates } from './impact-aggregates';
import { ChainHistoryStore } from './chain-history-store';
import { certifiedPeriods } from './certified-periods';
import type { ImpactContext } from 'src/common/voter-impact.types';
import { getVoteFreshness } from 'src/governance/vote-freshness';
import { drepIdAliasKey } from 'src/governance/drep-stake.util';
import {
  buildImpactPeriods,
  currentImpactKey,
  IMPACT_HISTORY_SQL,
  IMPACT_VOTES_SQL,
  mapImpactVote,
  type ImpactEvent,
  type ImpactQueryResult,
} from './voter-impact';
import { loadGovernanceTallies } from 'src/governance/governance-tally-source';
import { loadStakeVoter } from './stake-voter';
import { stakeAddressBech32 } from './stake-address';
import { lovelaceAsAdaOrNull } from 'src/governance/drep-stake.util';
import { Injectable, HttpException, HttpStatus } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Delegation, VoterData } from 'src/common/types';
import { BlockfrostService } from '../blockfrost/blockfrost.service';

/** A stored ada amount, or null when it is missing or not a finite number. */
function adaOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const ada = Number(value);
  return Number.isFinite(ada) ? ada : null;
}

@Injectable()
export class VoterService {
  constructor(
    @InjectDataSource('default')
    private readonly voltaireDb: DataSource,
    private readonly blockfrostService: BlockfrostService,
    private readonly chainHistory: ChainHistoryStore,
    private readonly impactAggregates: ImpactAggregateStore,
  ) {}
  async getVoter(voterIdentity: string): Promise<VoterData> {
    try {
      let voterData: any;
      let delegationHistory: any[] = [];

      if (voterIdentity.includes('drep')) {
        // Get DRep data from enhanced dreps table
        const drepData = await this.voltaireDb.query(
          'SELECT * FROM dreps WHERE drep_id = $1',
          [voterIdentity],
        );

        if (!drepData || drepData.length === 0) {
          // Fallback: try to fetch from Blockfrost
          try {
            const blockfrostDrep =
              await this.blockfrostService.getDRepInfo(voterIdentity);
            if (!blockfrostDrep) {
              throw new HttpException('DRep not found!', HttpStatus.NOT_FOUND);
            }

            // Get metadata if available
            let metadata = null;
            try {
              metadata =
                await this.blockfrostService.getDRepMetadata(voterIdentity);
            } catch (metadataError) {
              // Metadata is optional, continue without it
            }

            // Return DRep data from Blockfrost
            voterData = {
              address: metadata?.json_metadata?.body?.paymentAddress || null,
              total_stake: lovelaceAsAdaOrNull(blockfrostDrep.amount),
              drep_id: blockfrostDrep.drep_id,
              stake_address:
                metadata?.json_metadata?.body?.paymentAddress || null,
              given_name: metadata?.json_metadata?.body?.givenName || null,
              active: blockfrostDrep.active,
              retired: blockfrostDrep.retired,
            };

            // No delegation history available for non-synced DReps
            delegationHistory = [];

            return {
              ...voterData,
              delegationHistory,
              isDelegated: false,
              current_delegation: {
                kind: 'none',
                drep_id: null,
                source: 'not_applicable',
              },
            };
          } catch (blockfrostError) {
            throw new HttpException('DRep not found!', HttpStatus.NOT_FOUND);
          }
        }

        const drep = drepData[0];

        // Get delegators for this DRep
        const delegators = await this.voltaireDb.query(
          'SELECT stake_address, amount_lovelace, updated_at FROM drep_delegators WHERE drep_id = $1 ORDER BY updated_at DESC',
          [voterIdentity],
        );

        voterData = {
          address: drep.metadata?.json_metadata?.body?.paymentAddress || null,
          total_stake: adaOrNull(drep.voting_power_ada),
          drep_id: drep.drep_id,
          stake_address:
            drep.metadata?.json_metadata?.body?.paymentAddress || null,
          given_name: drep.metadata?.json_metadata?.body?.givenName || null,
          active: drep.active,
          retired: drep.retired,
        };

        delegationHistory = delegators.map((d) => ({
          stake_address: d.stake_address,
          amount: d.amount_lovelace,
          timestamp: d.updated_at,
          type: 'delegation',
          is_current: false,
        }));
      } else if (voterIdentity.includes('stake')) {
        return await loadStakeVoter(
          voterIdentity,
          this.voltaireDb,
          this.blockfrostService,
        );
      } else {
        // For regular addresses, try to get related stake addresses
        try {
          const relatedAddresses =
            await this.blockfrostService.getAddressesRelatedToStakeAddress(
              voterIdentity,
            );

          if (relatedAddresses && relatedAddresses.length > 0) {
            // Use the first related stake address
            const stakeAddress = relatedAddresses[0].address;
            return this.getVoter(stakeAddress);
          }

          return null;
        } catch (blockfrostError) {
          console.error('Blockfrost error for address:', blockfrostError);
          return null;
        }
      }

      return {
        ...voterData,
        delegationHistory,
        isDelegated: false,
        current_delegation: {
          kind: 'none',
          drep_id: null,
          source: 'not_applicable',
        },
      };
    } catch (error) {
      // Keep deliberate statuses (unknown record 404, outage 503) for clients.
      if (error instanceof HttpException) throw error;
      console.error('Error getting voter data:', error);
      throw new HttpException(
        'Failed to fetch voter data',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
  async getAdaHolderCurrentDelegation(stakeKey: string): Promise<Delegation> {
    // Wallets send the reward address as hex; the index stores bech32.
    const address = stakeAddressBech32(stakeKey);
    if (!address) return null;

    // The chain is authoritative and current; the index can lag by epochs.
    let target: string | null | undefined;
    try {
      const info = (await this.blockfrostService.getStakeAddressInfo(
        address,
      )) as { drep_id?: string | null } | null;
      if (info && (info.drep_id === null || typeof info.drep_id === 'string'))
        target = info.drep_id;
    } catch {
      // Provider unavailable: fall back to the indexed snapshot below.
    }
    if (target === null) return null;

    try {
      const delegationData = await this.voltaireDb.query(
        `SELECT dd.drep_id, d.metadata->'json_metadata'->'body'->>'givenName' as given_name, d.voting_power_ada, d.has_script
         FROM drep_delegators dd
         LEFT JOIN dreps d ON d.drep_id = dd.drep_id
         WHERE dd.stake_address = $1
         ORDER BY dd.updated_at DESC
         LIMIT 1`,
        [address],
      );
      const indexed = delegationData?.[0] ?? null;
      const drepId = target ?? indexed?.drep_id;
      if (!drepId) return null;
      // Index figures describe the indexed DRep; never attach them to another.
      const same = !!indexed && indexed.drep_id === drepId;
      return {
        drep_view: drepId,
        drep_raw: drepId,
        voting_power: same ? indexed.voting_power_ada : null,
        has_script: same ? indexed.has_script || false : false,
        stake_address_id: address,
      } as Delegation;
    } catch (error) {
      console.error('Error getting current delegation:', error);
      if (!target) return null;
      return {
        drep_view: target,
        drep_raw: target,
        voting_power: null,
        has_script: false,
        stake_address_id: address,
      } as Delegation;
    }
  }

  async getGovActions(
    voterIdentity: string,
    currentPage: number,
    itemsPerPage: number,
    drep?: string,
  ) {
    if (
      !voterIdentity.startsWith('stake') &&
      !voterIdentity.startsWith('drep')
    ) {
      throw new HttpException(
        'Impact requires a stake address or DRep ID; raw addresses are not supported',
        400,
      );
    }
    try {
      const direct = voterIdentity.startsWith('drep');
      // The current target and the observed history are independent reads.
      const [voter, events] = direct
        ? [null, []]
        : await Promise.all([
            loadStakeVoter(
              voterIdentity,
              this.voltaireDb,
              this.blockfrostService,
            ),
            this.voltaireDb.query<ImpactEvent[]>(IMPACT_HISTORY_SQL, [
              voterIdentity,
            ]),
          ]);
      const current = voter?.current_delegation ?? {
        kind: 'none' as const,
        drep_id: null,
        source: 'not_applicable' as const,
      };
      const [certificates, freshness] = await Promise.all([
        direct
          ? Promise.resolve(null)
          : this.chainHistory.load(voterIdentity, current),
        getVoteFreshness(this.voltaireDb, this.blockfrostService),
      ]);
      const complete = certificates !== null;
      const queryPeriods = complete
        ? certifiedPeriods(certificates, current)
        : buildImpactPeriods(events, current);
      const periods = queryPeriods.map(
        ({ key: _key, start_slot: _start, end_slot: _end, ...period }) =>
          period,
      );
      const [result] = await this.voltaireDb.query<ImpactQueryResult[]>(
        IMPACT_VOTES_SQL,
        [
          JSON.stringify(queryPeriods),
          direct ? voterIdentity : null,
          direct ? drepIdAliasKey(voterIdentity) : null,
          drep ?? null,
          drep ? drepIdAliasKey(drep) : null,
          itemsPerPage,
          (currentPage - 1) * itemsPerPage,
          freshness.chainEpoch,
        ],
      );
      const tallies = await loadGovernanceTallies(
        this.voltaireDb,
        this.blockfrostService,
        [...new Set(result.rows.map((row) => row.proposal_id))],
      );
      let state: ImpactContext['history']['state'] = 'unknown';
      if (direct) state = 'not_applicable';
      else if (complete)
        state = certificates.some((c) => c.event_type === 'delegation')
          ? 'delegated'
          : 'never_delegated';
      // Observed periods or a current target prove a delegation; their absence
      // proves nothing, so the observed fallback never reports never_delegated.
      else if (periods.length || voter?.isDelegated) state = 'delegated';
      let coverage: ImpactContext['history']['coverage'] = direct
        ? 'not_applicable'
        : 'observed';
      if (complete) coverage = 'complete';
      let aggregates = unavailableAggregates('delegation_history_unavailable');
      if (direct) aggregates = unavailableAggregates('not_applicable');
      else if (complete)
        aggregates = await this.impactAggregates.load(
          voterIdentity,
          current,
          drep,
        );
      const context: ImpactContext = {
        current_delegation: current,
        periods,
        history: {
          coverage,
          reason: direct || complete ? null : 'historical_coverage_unverified',
          state,
        },
        summary: {
          actions: result.actions,
          dreps: result.by_drep.length,
          byAutomatic: result.by_automatic.map((row) => ({
            ...row,
            is_current: periods.some(
              (p) => p.kind === row.kind && p.is_current,
            ),
          })),
          byDrep: result.by_drep.map(({ voter_key, ...row }) => ({
            ...row,
            is_current: voter_key === currentImpactKey(current),
          })),
        },
        aggregates,
        ...freshness,
      };
      return {
        ...context,
        data: result.rows.map((row) => ({
          ...tallies.get(row.proposal_id),
          ...mapImpactVote(row, periods),
        })),
        totalItems: result.total_items,
        currentPage,
        itemsPerPage,
        totalPages: Math.ceil(result.total_items / itemsPerPage),
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new HttpException(
        'Failed to fetch governance actions',
        HttpStatus.INTERNAL_SERVER_ERROR,
        { cause: error },
      );
    }
  }
}
