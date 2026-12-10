import { ImpactAggregateStore } from './impact-aggregate-store';
import { unavailableAggregates } from './impact-aggregates';
import { certifiedPeriods } from './certified-periods';
import type { ImpactContext } from 'src/common/voter-impact.types';
import {
  drepIdAliasKey,
  lovelaceAsAdaOrNull,
} from 'src/governance/drep-stake.util';
import {
  actionRef,
  GatewayActions,
  mapBounded,
  type ActionPoint,
  type GatewayAction,
} from 'src/governance/gateway-actions';
import { gatewayFailureReason } from 'src/governance/gateway-failure';
import {
  currentImpactKey,
  directImpactResult,
  matchImpactVotes,
  mapImpactVote,
} from './voter-impact';
import {
  readDirectImpactPage,
  type DirectImpactPage,
} from './direct-impact-votes';
import { loadGovernanceTallies } from 'src/governance/governance-tally-source';
import { loadStakeVoter } from './stake-voter';
import { stakeAddressBech32 } from './stake-address';
import { readStakeImpactVotes } from './stake-impact-votes';
import {
  DELEGATION_HISTORY_COVERAGE,
  DrepGatewayReads,
  readDelegationCertificates,
  type DrepVote,
} from './drep-gateway-reads';
import {
  Injectable,
  HttpException,
  HttpStatus,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Delegation, VoterData } from 'src/common/types';
import { BlockfrostService } from '../blockfrost/blockfrost.service';

const documentOf = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

/** A stored ada amount, or null when it is missing or not a finite number. */
function adaOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const ada = Number(value);
  return Number.isFinite(ada) ? ada : null;
}

@Injectable()
export class VoterService {
  private readonly logger = new Logger(VoterService.name);

  constructor(
    @InjectDataSource('default')
    private readonly voltaireDb: DataSource,
    private readonly blockfrostService: BlockfrostService,
    private readonly gateway: GatewayActions,
    private readonly dreps: DrepGatewayReads,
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
          this.blockfrostService,
          this.dreps,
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
      const direct = voterIdentity.startsWith('drep') ? voterIdentity : null;
      const certificates = direct
        ? Promise.resolve([])
        : readDelegationCertificates(this.blockfrostService, voterIdentity);
      const [voter, history] = await Promise.all([
        direct
          ? null
          : loadStakeVoter(
              voterIdentity,
              this.blockfrostService,
              this.dreps,
              certificates,
            ),
        certificates,
      ]);
      const current = voter?.current_delegation ?? {
        kind: 'none' as const,
        drep_id: null,
        source: 'not_applicable' as const,
      };
      const queryPeriods = direct ? [] : certifiedPeriods(history, current);
      const filterKey = drep ? drepIdAliasKey(drep) : null;
      const hasDrepPeriod = queryPeriods.some(
        (p) =>
          p.usable && p.kind === 'drep' && (!filterKey || p.key === filterKey),
      );
      const offset = (currentPage - 1) * itemsPerPage;
      // A filter naming another DRep leaves a direct DRep nothing to show.
      const directPage: Promise<DirectImpactPage> | DirectImpactPage =
        direct && (!filterKey || filterKey === drepIdAliasKey(direct))
          ? readDirectImpactPage(
              this.blockfrostService,
              direct,
              offset,
              itemsPerPage,
            )
          : { rows: [], total: 0 };
      const stakeVotes: Promise<DrepVote[]> | DrepVote[] = hasDrepPeriod
        ? readStakeImpactVotes(this.blockfrostService, voterIdentity)
        : [];
      // Automatic-option periods count every action they covered, so that
      // list is read alongside the votes; anything else needs only the
      // actions on the record.
      const automatic =
        !direct &&
        !drep &&
        queryPeriods.some((p) => p.usable && p.kind !== 'drep');
      const [votes, page, names, list] = await Promise.all([
        stakeVotes,
        directPage,
        this.dreps.names(
          direct ? [direct] : queryPeriods.map((p) => p.drep_id),
        ),
        automatic ? this.gateway.listActions() : null,
      ]);
      const { actions, ...point } = list
        ? {
            actions: new Map(list.actions.map((a) => [actionRef(a), a])),
            updatedAt: list.updatedAt,
            epoch: list.epoch,
          }
        : await this.actionsById(
            direct
              ? page.rows.map(actionRef)
              : votes.map((vote) => vote.action),
          );
      for (const period of queryPeriods)
        period.drep_name = names.get(period.drep_id) ?? null;
      const periods = queryPeriods.map(
        ({ key: _key, start_slot: _start, end_slot: _end, ...period }) =>
          period,
      );
      const result = direct
        ? directImpactResult({
            drepId: direct,
            page,
            actions,
            name: names.get(direct) ?? null,
          })
        : matchImpactVotes({
            periods: queryPeriods,
            votes,
            actions,
            names,
            filter: drep ?? null,
            chainEpoch: point.epoch,
            limit: itemsPerPage,
            offset,
          });
      const pageActions = [
        ...new Map(
          result.rows.map((row) => [
            row.proposal_id,
            actions.get(`${row.proposal_tx_hash}#${row.cert_index}`),
          ]),
        ).values(),
      ].filter((a): a is GatewayAction => !!a);
      const [anchors, tallies, aggregates] = await Promise.all([
        mapBounded(pageActions, (a) => this.gateway.anchor(a)),
        loadGovernanceTallies(
          this.voltaireDb,
          this.blockfrostService,
          pageActions.map((a) => a.id),
        ),
        direct
          ? unavailableAggregates('not_applicable')
          : this.impactAggregates.load({
              current,
              certificates: history,
              coverage: DELEGATION_HISTORY_COVERAGE.coverage,
              votes: null,
              filter: drep,
              actions: () => this.gateway.listActions(),
            }),
      ]);
      const documents = new Map(
        pageActions.map((a, i) => [a.id, anchors[i].document]),
      );
      let historyState: ImpactContext['history']['state'] = 'never_delegated';
      if (direct) historyState = 'not_applicable';
      else if (
        history.some((c) => c.event_type === 'delegation') ||
        voter?.isDelegated
      )
        historyState = 'delegated';
      else if (current.source === 'unavailable') historyState = 'unknown';
      const context: ImpactContext = {
        current_delegation: current,
        periods,
        history: {
          ...(direct
            ? { coverage: 'not_applicable', reason: null }
            : DELEGATION_HISTORY_COVERAGE),
          state: historyState,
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
        updatedAt: point.updatedAt,
        epoch: point.epoch,
        chainEpoch: point.epoch,
      };
      return {
        ...context,
        data: result.rows.map((row) => ({
          ...tallies.get(row.proposal_id),
          ...mapImpactVote(
            {
              ...row,
              // An unlisted action has no anchor read; keep the record's text.
              metadata:
                documentOf(documents.get(row.proposal_id)) ?? row.metadata,
            },
            periods,
          ),
        })),
        totalItems: result.total_items,
        currentPage,
        itemsPerPage,
        totalPages: Math.ceil(result.total_items / itemsPerPage),
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.warn(
        `Voter impact unavailable (${gatewayFailureReason(error)})`,
      );
      throw new ServiceUnavailableException(
        'Voter impact is unavailable: the Cardano gateway could not answer.',
        { cause: error },
      );
    }
  }

  /** The record's actions by ID, with the gateway's indexed point. */
  private async actionsById(
    refs: string[],
  ): Promise<{ actions: Map<string, GatewayAction> } & ActionPoint> {
    const [actions, point] = await Promise.all([
      this.gateway.byIds(refs),
      this.gateway.point(),
    ]);
    return { actions, ...point };
  }
}
