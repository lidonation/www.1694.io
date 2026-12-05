import { ownedProfileIds } from '../../common/profile-owner';
import { loadGovernanceTallies } from 'src/governance/governance-tally-source';
import {
  gatewayDrepVotesQuery,
  parseGatewayDrepVotes,
  parseGatewayVoteAnchor,
} from 'src/governance/gateway-drep-votes';
import {
  DREP_VOTES_PAGE_SIZE,
  type DRepVoteLocation,
  type DRepVotesFilters,
} from 'src/common/drep-votes.types';
import { escapeLikePattern } from 'src/common/like-pattern';
import {
  DREP_VOTES_LOCATE_SQL,
  DREP_VOTES_SQL,
  mapDRepVote,
  type DRepVotesQueryResult,
} from 'src/governance/drep-votes';
import { getVoteFreshness } from 'src/governance/vote-freshness';
import { getProfileMetrics } from 'src/governance/profile-metrics';
import type { DRepParticipation } from 'src/common/profile-api.types';
import {
  PROFILE_PARTICIPATION_SQL,
  unavailableParticipation,
} from 'src/governance/profile-participation';
import { isVotingOption } from 'src/governance/drep-stake.util';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, Repository, ILike, In } from 'typeorm';
import { bech32 } from 'bech32';
import { Drep as VoltaireDrep } from 'src/entities/drep.entity';
import { Signature } from 'src/entities/signatures.entity';
import { Drep } from 'src/entities/governance/drep.entity';
import { DrepDelegator } from 'src/entities/governance/drep-delegator.entity';
import { DrepTimelineEvent } from 'src/entities/governance/drep-timeline-event.entity';
import { Proposal } from 'src/entities/governance/proposal.entity';
import { ProposalVote } from 'src/entities/governance/proposal-vote.entity';
import { ProposalMetadata } from 'src/entities/governance/proposal-metadata.entity';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import {
  LIVE_STAKE_FOR_DREP_SQL,
  sumLovelaceAsAda,
} from 'src/governance/drep-stake.util';

interface GetAllDRepsParams {
  query?: string;
  currentPage?: number;
  itemsPerPage?: number;
  sortColumn?: string;
  sortOrder?: string;
  onChainStatus?: 'active' | 'inactive';
  campaignStatus?: 'claimed' | 'unclaimed';
  includeRetired?: boolean;
  dRepViews?: string[];
  type?: 'has_script';
}

type DRepVotesPage = Awaited<
  ReturnType<DRepRepository['getDRepVotedGovActions']>
>;

@Injectable()
export class DRepRepository extends Repository<VoltaireDrep> {
  constructor(
    @InjectDataSource('default')
    private readonly voltaireDb: DataSource,
    private readonly blockfrostService: BlockfrostService,
  ) {
    super(VoltaireDrep, voltaireDb.createEntityManager());
  }

  async isProfileOwner(profileId: number, stakeKey: string) {
    return (await ownedProfileIds(this.voltaireDb, stakeKey)).includes(
      Number(profileId),
    );
  }

  async createDrep(drepData: any) {
    return this.insert(drepData);
  }

  async updateDrep(id: number, updateData: any) {
    return this.update(id, updateData);
  }

  async findById(id: number) {
    return this.createQueryBuilder('drep')
      .where('drep.id = :id', { id })
      .getRawMany();
  }

  async insertMany(dreps: any[]) {
    return this.insert(dreps);
  }

  async getAllWithSignatures() {
    return this.createQueryBuilder('drep')
      .leftJoinAndSelect('signature', 'signature', 'signature.drepId = drep.id')
      .getRawMany();
  }

  async getByViews(views: string[]) {
    if (views.length === 0) return [];

    return this.createQueryBuilder('drep')
      .leftJoinAndSelect('drep.signatures', 'signature')
      .where('signature.drep_bech32 IN (:...views)', { views })
      .getRawMany();
  }

  async getByIdWithSignature(drepId: number) {
    return this.createQueryBuilder('drep')
      .leftJoinAndSelect('signature', 'signature', 'signature.drepId = drep.id')
      .where('drep.id = :drepId', { drepId })
      .getRawMany();
  }

  async getByVoterIdWithSignature(drepVoterId: string) {
    return this.createQueryBuilder('drep')
      .leftJoinAndSelect('signature', 'signature', 'signature.drepId = drep.id')
      .where('signature.drep_bech32 = :drepVoterId', { drepVoterId })
      .getRawMany();
  }
  async getVoltaireDRepViaVoterID(drepVoterId: string) {
    return this.createQueryBuilder('drep')
      .leftJoinAndSelect('signature', 'signature', 'signature.drepId = drep.id')
      .where('signature.drep_bech32 ILIKE :drepVoterId', { drepVoterId })
      .getRawOne();
  }

  async verifyOwnership(voterId: string, drepId: string): Promise<Signature[]> {
    return this.voltaireDb.getRepository(Signature).find({
      where: { voterId, drep_bech32: drepId },
    });
  }

  async checkDRepClaimStatus(stakeKey: string) {
    return this.createQueryBuilder('drep')
      .leftJoinAndSelect('drep.signatures', 'signature')
      .where('signature.stakeKey = :stakeKey', { stakeKey })
      .getOne();
  }

  async getClaimedProfiles(voterId: string) {
    const claimedProfiles = await this.voltaireDb
      .getRepository(Signature)
      .find({
        where: { voterId },
        relations: {
          drep: true,
        },
      });

    if (!claimedProfiles || claimedProfiles.length === 0) {
      return [];
    }

    return claimedProfiles.map((profile) => ({
      voterDRepBech32: profile.voterId,
      voterStakeKey: profile.stakeKey,
      claimedDRepId: profile.drep.id,
      claimedDRepBech32: profile.drep_bech32,
      voterSignatureKey: profile.signatureKey,
      voterSignature: profile.signature,
      voterSignatureType: profile.type,
      claimMethod:
        profile.voterId == profile.drep_bech32 ? 'hot_wallet' : 'login_file',
    }));
  }

  async getAllDReps(params: GetAllDRepsParams) {
    const {
      query,
      currentPage = 1,
      itemsPerPage = 20,
      sortColumn,
      sortOrder,
      onChainStatus,
      campaignStatus,
      includeRetired,
      dRepViews,
      type,
    } = params;

    const queryBuilder = this.voltaireDb
      .getRepository(Drep)
      .createQueryBuilder('drep')
      // Join delegators where the DRep ID *or* Hex matches any alias of this DRep (same hex suffix)
      // This ensures we count delegations regardless of whether they used the Legacy or CIP-129 ID
      .leftJoin(
        'drep_delegators',
        'delegator',
        `(delegator.drep_id IN (SELECT d2.drep_id FROM dreps d2 WHERE LOWER(RIGHT(d2.hex, 56)) = LOWER(RIGHT(drep.hex, 56))) 
         OR delegator.drep_id IN (SELECT d3.hex FROM dreps d3 WHERE LOWER(RIGHT(d3.hex, 56)) = LOWER(RIGHT(drep.hex, 56))))`,
      )

      .addSelect(
        'COUNT(DISTINCT delegator.stake_address)',
        'live_delegation_count',
      )
      .addSelect('SUM(delegator.amount_lovelace)', 'live_stake_lovelace')

      // Aggregate votes from ALL aliases of this DRep
      .addSelect((subQuery) => {
        return subQuery
          .select('COUNT(pv.id)', 'vote_count')
          .from(ProposalVote, 'pv')
          .where(
            `pv.voter IN (SELECT d_alias.drep_id FROM dreps d_alias WHERE LOWER(RIGHT(d_alias.hex, 56)) = LOWER(RIGHT(drep.hex, 56)))`,
          );
      }, 'computed_vote_count')

      .groupBy('drep.drep_id')
      .addGroupBy('drep.hex');

    // Consolidate duplicates: Filter to keep only the latest (priority by length, then createdAt)
    // We group by the last 56 chars of hex (removing potential 2-char prefix like '22' or '23')
    queryBuilder.andWhere((qb) => {
      const subQuery = qb
        .subQuery()
        .select('DISTINCT ON (LOWER(RIGHT(d.hex, 56))) d.drep_id')
        .from(Drep, 'd')
        .orderBy('LOWER(RIGHT(d.hex, 56))')
        .addOrderBy('LENGTH(d.hex)', 'DESC') // Prioritize CIP-129 (longer)
        .addOrderBy('d.created_at', 'DESC')
        .getQuery();
      return 'drep.drep_id IN ' + subQuery;
    });

    // Apply search filter. CIP-119 wraps body fields as { "@value": "..." }, so
    // prefer the unwrapped @value and fall back to the raw scalar for older
    // metadata that stored a plain string. Name matching is ILIKE-contains OR
    // pg_trgm similarity (`%`, default threshold 0.3) for typo tolerance —
    // both backed by the idx_dreps_given_name_trgm GIN index.
    const nameExpr = `COALESCE(drep.metadata->'json_metadata'->'body'->'givenName'->>'@value', drep.metadata->'json_metadata'->'body'->>'givenName', '')`;
    if (query) {
      queryBuilder.andWhere(
        `(drep.drepId ILIKE :search OR drep.hex ILIKE :search
          OR ${nameExpr} ILIKE :search
          OR ${nameExpr} % :q
          OR COALESCE(drep.metadata->'json_metadata'->'body'->'paymentAddress'->>'@value', drep.metadata->'json_metadata'->'body'->>'paymentAddress') ILIKE :search)`,
        { search: `%${query}%`, q: query },
      );
    }

    // Apply status filters
    if (onChainStatus === 'active') {
      queryBuilder.andWhere('drep.active = :active', { active: true });
    } else if (onChainStatus === 'inactive') {
      queryBuilder.andWhere('drep.active = :active', { active: false });
    }

    if (!includeRetired) {
      queryBuilder.andWhere('drep.retired = :retired', { retired: false });
    }

    // Apply campaign status (claimed/unclaimed)
    if (dRepViews && dRepViews.length > 0) {
      if (campaignStatus === 'claimed') {
        queryBuilder.andWhere('drep.drepId IN (:...views)', {
          views: dRepViews,
        });
      } else if (campaignStatus === 'unclaimed') {
        queryBuilder.andWhere('drep.drepId NOT IN (:...views)', {
          views: dRepViews,
        });
      }
    }

    // Apply type filter
    if (type === 'has_script') {
      queryBuilder.andWhere('drep.hasScript = :hasScript', { hasScript: true });
    }

    // Apply sorting
    // COALESCE the numeric columns so DReps whose voting power has not been
    // synced yet (NULL) sort as 0 instead of vanishing off the top. The prior
    // `NULLS FIRST`/`NULLS LAST` branch keyed off the raw (lower-case) sortOrder,
    // so a default DESC sort landed on NULLS FIRST and floated unsynced DReps to
    // the top — hiding the real high-voting-power DReps.
    const sortColumnMap = {
      delegation_vote_count: 'COALESCE(drep.delegation_vote_count, 0)',
      live_stake: 'COALESCE(drep.voting_power_ada, 0)',
      voting_power: 'COALESCE(drep.voting_power_ada, 0)',
      governance_vote_count: 'computed_vote_count',
    };

    const dbSortColumn =
      sortColumnMap[sortColumn] || 'COALESCE(drep.voting_power_ada, 0)';
    const dbSortOrder = sortOrder?.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

    if (query) {
      // With an active search, surface the closest name matches first, then fall
      // back to the requested column for ties (and for non-name/ID matches).
      queryBuilder
        .orderBy(`similarity(${nameExpr}, :q)`, 'DESC')
        .addOrderBy(dbSortColumn, dbSortOrder);
    } else {
      queryBuilder.orderBy(dbSortColumn, dbSortOrder);
    }

    // Get total count for pagination
    const totalItems = await queryBuilder.getCount();

    // Apply pagination
    const offset = (currentPage - 1) * itemsPerPage;
    queryBuilder.skip(offset).take(itemsPerPage);

    const { entities, raw } = await queryBuilder.getRawAndEntities();

    // Transform to expected format
    const transformedData = entities.map((drep) => {
      const rawResult = raw.find((r) => r.drep_drep_id === drep.drepId);
      const liveCount = parseInt(rawResult?.live_delegation_count || '0');
      const liveStakeLovelace = rawResult?.live_stake_lovelace || '0';
      const liveStakeAda = parseInt(liveStakeLovelace) / 1000000;
      const voteCount = parseInt(rawResult?.computed_vote_count || '0');

      // CIP-119 wraps values as { "@value": "..." }. Unwrap objects, and tolerate
      // metadata that stored the value as a (possibly doubly-encoded) JSON string,
      // so the name renders as text instead of "[object Object]".
      let givenName: any =
        drep.metadata?.json_metadata?.body?.givenName ?? null;
      if (givenName && typeof givenName === 'object') {
        givenName = givenName['@value'] ?? null;
      } else if (
        typeof givenName === 'string' &&
        givenName.trim().startsWith('{')
      ) {
        try {
          const parsed = JSON.parse(givenName);
          givenName = parsed['@value'] ?? parsed.givenName ?? givenName;
        } catch (e) {
          // If parse fails, keep original string
        }
      }

      let imageUrl =
        drep.metadata?.json_metadata?.body?.image?.contentUrl || null;
      if (imageUrl && imageUrl.startsWith('ipfs://')) {
        imageUrl = imageUrl.replace('ipfs://', 'https://ipfs.io/ipfs/');
      }

      return {
        chain_id: drep.hex,
        view: drep.drepId,
        url: drep.metadata?.url || null,
        voting_power: drep.votingPowerAda || '0',
        has_script: drep.hasScript,
        active: drep.active,
        retired: drep.retired,
        tx_hash: null,
        last_register_time: drep.updatedAt,
        given_name: givenName,
        image_url: imageUrl,
        delegation_vote_count: liveCount,
        delegatorsCount: liveCount,
        live_stake: liveStakeAda.toString(),
        governance_vote_count: voteCount,
        format: drep.hex.length === 58 ? 'cip129' : 'legacy',
      };
    });

    return {
      data: transformedData,
      totalItems,
    };
  }

  async getDrepDetails(drepVoterId: string) {
    const drepData = await this.voltaireDb
      .getRepository(Drep)
      .findOne({ where: { drepId: drepVoterId } });

    if (!drepData) return null;

    return {
      view: drepData.drepId,
      chain_id: drepData.hex,
      has_script: drepData.hasScript,
      active: drepData.active,
      retired: drepData.retired,
      voting_power: drepData.votingPowerAda,
      delegation_vote_count: drepData.delegationVoteCount,
      governance_vote_count: drepData.governanceVoteCount,
      given_name: drepData.metadata?.json_metadata?.body?.givenName || null,
      image_url:
        drepData.metadata?.json_metadata?.body?.image?.contentUrl || null,
      metadata_url: drepData.metadata?.url || null,
      payment_address:
        drepData.metadata?.json_metadata?.body?.paymentAddress || null,
      objectives: drepData.metadata?.json_metadata?.body?.objectives || null,
      motivations: drepData.metadata?.json_metadata?.body?.motivations || null,
      qualifications:
        drepData.metadata?.json_metadata?.body?.qualifications || null,
    };
  }

  async getDrepDateOfRegistration(drepVoterId: string) {
    // First try to find registration event in timeline
    const regEvent = await this.voltaireDb
      .getRepository(DrepTimelineEvent)
      .findOne({
        where: { drepId: drepVoterId, eventType: 'registration' },
        order: { timestamp: 'ASC' },
      });

    if (regEvent) {
      return [
        {
          drep_hash_id: 0,
          reg_tx_hash: regEvent.txHash,
          date_of_registration: regEvent.timestamp,
          epoch_of_registration: regEvent.epoch,
        },
      ];
    }

    const drepData = await this.voltaireDb
      .getRepository(Drep)
      .findOne({ where: { drepId: drepVoterId } });

    return [
      {
        drep_hash_id: 0,
        reg_tx_hash: '',
        date_of_registration: drepData?.createdAt || null,
        epoch_of_registration: 0,
      },
    ];
  }

  async getEpochs(startingTime: Date, endingTime: Date) {
    return [];
  }

  async getDrepVotingActivity(
    drepVoterId: string,
    startingTime: Date,
    endingTime: Date,
  ) {
    const votingEvents = await this.voltaireDb
      .getRepository(DrepTimelineEvent)
      .createQueryBuilder('event')
      .where('event.drepId = :drepId', { drepId: drepVoterId })
      .andWhere('event.eventType = :eventType', { eventType: 'vote' })
      .andWhere('event.timestamp >= :startTime', { startTime: startingTime })
      .andWhere('event.timestamp <= :endTime', { endTime: endingTime })
      .orderBy('event.timestamp', 'DESC')
      .getMany();

    if (votingEvents.length === 0) return [];

    // Batch-enrich with proposal lifecycle fields and DRep vote counts
    const proposalIds = [
      ...new Set(
        votingEvents
          .map(
            (e) => e.metadata?.gov_action_proposal_id || e.metadata?.proposalId,
          )
          .filter(Boolean),
      ),
    ];

    type ProposalRow = {
      id: string;
      governance_type: string | null;
      expiration_epoch: string | null;
      ratified_epoch: string | null;
      enacted_epoch: string | null;
      dropped_epoch: string | null;
      expired_epoch: string | null;
    };
    const [proposalRows, tallies] = await Promise.all([
      this.voltaireDb.query<ProposalRow[]>(
        `SELECT id, governance_type, expiration_epoch, ratified_epoch, enacted_epoch,
                dropped_epoch, expired_epoch FROM proposals WHERE id = ANY($1)`,
        [proposalIds],
      ),
      loadGovernanceTallies(
        this.voltaireDb,
        this.blockfrostService,
        proposalIds,
      ),
    ]);
    const proposalMap = new Map(proposalRows.map((p) => [p.id, p]));

    return votingEvents.map((event) => {
      const proposalId =
        event.metadata?.gov_action_proposal_id ||
        event.metadata?.proposalId ||
        'unknown';
      const p = proposalMap.get(proposalId);
      const tally = tallies.get(proposalId);
      return {
        view: drepVoterId,
        gov_action_proposal_id: proposalId,
        prop_inception: event.timestamp,
        type: 'voting_activity',
        description: event.metadata?.description || 'Voting activity',
        voting_anchor_id: event.metadata?.voting_anchor_id || 'unknown',
        vote: event.metadata?.vote || 'unknown',
        metadata: event.metadata || {},
        time_voted: event.timestamp,
        proposal_epoch: event.epoch,
        voting_epoch: event.epoch,
        url: event.metadata?.url || null,
        governance_type: p?.governance_type ?? null,
        expiration_epoch:
          p?.expiration_epoch != null ? Number(p.expiration_epoch) : null,
        ratified_epoch:
          p?.ratified_epoch != null ? Number(p.ratified_epoch) : null,
        enacted_epoch:
          p?.enacted_epoch != null ? Number(p.enacted_epoch) : null,
        dropped_epoch:
          p?.dropped_epoch != null ? Number(p.dropped_epoch) : null,
        expired_epoch:
          p?.expired_epoch != null ? Number(p.expired_epoch) : null,
        ...tally,
      };
    });
  }

  async getEpochParams() {
    try {
      const epochParams = await this.blockfrostService.getEpochParameters();
      return epochParams;
    } catch (error) {
      console.error('Error fetching epoch parameters from Blockfrost:', error);
      return [];
    }
  }

  async getDrepDelegatorsWithVotingPower(
    drepVoterId: string,
    currentPage: number,
    itemsPerPage: number,
    sort?: string,
    order?: string,
  ) {
    // First verify the DRep exists and get its canonical ID
    const canonicalId = await this.resolveDrepId(drepVoterId);

    if (!canonicalId) {
      return {
        data: [],
        totalItems: 0,
        currentPage,
        itemsPerPage,
        totalPages: 0,
      };
    }

    const drepRecord = await this.voltaireDb
      .getRepository(Drep)
      .findOne({ where: { drepId: canonicalId } });

    if (!drepRecord) {
      return {
        data: [],
        totalItems: 0,
        currentPage,
        itemsPerPage,
        totalPages: 0,
      };
    }

    // Use getAllDrepIds to find all aliases
    const canonicalIds = await this.getAllDrepIds(drepVoterId);

    // Also include HEX in the lookup if available, as some records might use it
    const searchIds = [...canonicalIds];
    if (drepRecord.hex) {
      searchIds.push(drepRecord.hex);
    }

    if (searchIds.length === 0) {
      return {
        data: [],
        totalItems: 0,
        currentPage,
        itemsPerPage,
        totalPages: 0,
      };
    }

    const queryBuilder = this.voltaireDb
      .getRepository(DrepDelegator)
      .createQueryBuilder('delegator')
      .where('delegator.drepId IN (:...ids)', { ids: searchIds });

    // Apply sorting
    const sortColumn =
      sort === 'power'
        ? 'delegator.votingPowerLovelace'
        : 'delegator.updatedAt';
    const sortOrder = order?.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
    queryBuilder.orderBy(sortColumn, sortOrder);

    // Get total count
    const totalItems = await queryBuilder.getCount();
    const totalPages = Math.ceil(totalItems / itemsPerPage);

    // Apply pagination
    const offset = (currentPage - 1) * itemsPerPage;
    queryBuilder.skip(offset).take(itemsPerPage);

    const delegators = await queryBuilder.getMany();

    return {
      data: delegators.map((delegator) => ({
        stakeAddress: delegator.stakeAddress,
        delegationEpoch: null,
        votingPower: delegator.votingPowerLovelace
          ? (parseInt(delegator.votingPowerLovelace) / 1_000_000).toString()
          : '0',
      })),
      totalItems,
      currentPage,
      itemsPerPage,
      totalPages,
    };
  }

  async getDrepStats(drepVoterId: string) {
    const canonicalId = await this.resolveDrepId(drepVoterId);

    if (!canonicalId) {
      return {
        delegators: 0,
        votes: 0,
        votingPower: 0,
      };
    }

    const drepData = await this.voltaireDb
      .getRepository(Drep)
      .findOne({ where: { drepId: canonicalId } });

    if (!drepData) {
      return {
        delegators: 0,
        votes: 0,
        votingPower: 0,
      };
    }

    // Use raw query to get accurate delegator count
    const rawDelegatorCheck = await this.voltaireDb.query(
      `
      SELECT COUNT(*) as count 
      FROM drep_delegators dd 
      WHERE dd.drep_id = $1 OR dd.drep_id = $2
    `,
      [drepVoterId, drepData.hex],
    );

    const drepDelegatorsCount = parseInt(rawDelegatorCheck[0]?.count || '0');

    const canonicalIds = await this.getAllDrepIds(drepVoterId);
    let drepVotesCount = 0;
    if (canonicalIds.length > 0) {
      drepVotesCount = await this.voltaireDb
        .getRepository(ProposalVote)
        .count({ where: { voter: In(canonicalIds) } });
    }

    const votingPower = drepData.votingPowerAda
      ? parseFloat(drepData.votingPowerAda)
      : 0;

    return {
      delegators: drepDelegatorsCount,
      votes: drepVotesCount,
      votingPower,
    };
  }

  async getDrepDelegators(
    drepVoterId: string,
    startingTime: Date,
    endingTime: Date,
  ) {
    const canonicalIds = await this.getAllDrepIds(drepVoterId);

    if (canonicalIds.length === 0) {
      return [];
    }

    const timelineEvents = await this.voltaireDb
      .createQueryBuilder()
      .select('*')
      .from('drep_timeline_event', 'dte')
      .where('dte.drep_id IN (:...drepIds)', { drepIds: canonicalIds })
      .andWhere("dte.event_type = 'delegation'")
      .andWhere('dte.timestamp >= :startTime', { startTime: startingTime })
      .andWhere('dte.timestamp <= :endTime', { endTime: endingTime })
      .orderBy('dte.timestamp', 'DESC')
      .getRawMany();

    return timelineEvents.map((event) => {
      const meta =
        typeof event.metadata === 'string'
          ? JSON.parse(event.metadata)
          : event.metadata;
      return {
        stake_address: event.stake_address,
        target_drep: event.drep_id,
        current_drep: meta?.current_drep || event.drep_id,
        previous_drep: meta?.previous_drep || event.previous_drep,
        timestamp: event.timestamp,
        delegation_epoch: meta?.delegation_epoch || event.epoch,
        tx_hash: event.tx_hash,
        type: 'delegation' as const,
        total_stake: meta?.total_stake || '0',
        total_stake_ada: parseFloat(meta?.total_stake) / 1_000_000 || 0,
        voting_power_lovelace: meta?.total_stake || '0',
        voting_power_ada: parseFloat(meta?.total_stake) / 1_000_000 || 0,
        added_power: meta?.added_power,
        delegation_status: meta?.delegation_status,
        current_delegated_drep: meta?.current_drep,
        epochNo: event.epoch,
        epoch: event.epoch,
        slot: event.slot,
      };
    });
  }

  async isDrepRegistered(voterId: string) {
    const drepData = await this.voltaireDb
      .getRepository(Drep)
      .findOne({ where: { drepId: voterId } });

    return {
      registered: drepData && !drepData.retired,
      deposit: null,
      view: voterId,
    };
  }

  async getDrepMetadata(voterId: string) {
    const drepData = await this.voltaireDb
      .getRepository(Drep)
      .findOne({ where: { drepId: voterId } });

    if (!drepData) return [];

    return [
      {
        given_name: drepData.metadata?.json_metadata?.body?.givenName || null,
        image_url:
          drepData.metadata?.json_metadata?.body?.image?.contentUrl || null,
        metadata_url: drepData.metadata?.url || null,
        objectives: drepData.metadata?.json_metadata?.body?.objectives || null,
        motivations:
          drepData.metadata?.json_metadata?.body?.motivations || null,
        qualifications:
          drepData.metadata?.json_metadata?.body?.qualifications || null,
        metadata: drepData.metadata,
      },
    ];
  }

  async getDrepMetadataUrl(voterId: string) {
    const drepData = await this.voltaireDb
      .getRepository(Drep)
      .findOne({ where: { drepId: voterId } });

    return [{ metadata_url: drepData?.metadata?.url || null }];
  }

  async getVoterProfileData(stakeKey: string) {
    return { delegation: null, registration: null };
  }

  async getGovernanceParticipation(
    voterId: string,
  ): Promise<DRepParticipation> {
    if (isVotingOption(voterId))
      return unavailableParticipation('automatic_option');
    const canonical = await this.resolveDrepId(voterId);
    if (!canonical) return unavailableParticipation('unknown_drep');
    const ids = await this.getAllDrepIds(voterId);
    const [row] = await this.voltaireDb.query<
      Array<{
        registration_epoch: number | null;
        total_actions: string;
        participation: string;
      }>
    >(PROFILE_PARTICIPATION_SQL, [ids]);
    if (
      row?.registration_epoch === null ||
      row?.registration_epoch === undefined
    )
      return unavailableParticipation('registration_unavailable');
    const epoch = Number(row.registration_epoch);
    const total = Number(row.total_actions);
    if (!total) return unavailableParticipation('no_closed_actions', epoch);
    const voted = Number(row.participation);
    return {
      participation: voted,
      total_actions: total,
      non_participation: total - voted,
      rate: (voted / total) * 100,
      reason: null,
      window: { kind: 'since_registration', registration_epoch: epoch },
    };
  }

  /** Only anchors recorded on a stored DRep vote may be fetched for display. */
  async hasVoteAnchor(url: string, hash: string): Promise<boolean> {
    if (this.blockfrostService?.gatewayDrepVotesEnabled) {
      return parseGatewayVoteAnchor(
        await this.blockfrostService.getGatewayDrepVotingData(
          'drep-vote-anchor',
          new URLSearchParams({ url, hash }).toString(),
        ),
      );
    }
    const rows = await this.voltaireDb.query<unknown[]>(
      `SELECT 1 FROM proposal_votes
        WHERE anchor_hash=$2 AND anchor_url=$1 AND LOWER(voter_role)='drep' LIMIT 1`,
      [url, hash],
    );
    return rows.length > 0;
  }

  async getDRepVotedGovActions(
    voterId: string,
    currentPage = 1,
    itemsPerPage = 5,
    filters: DRepVotesFilters = {},
  ) {
    if (this.blockfrostService?.gatewayDrepVotesEnabled) {
      const { record, freshness } = await this.getGatewayDrepVotes(
        voterId,
        itemsPerPage,
        (currentPage - 1) * itemsPerPage,
        filters,
      );
      return this.presentDRepVotesPage(
        record,
        currentPage,
        itemsPerPage,
        freshness,
        true,
      );
    }
    const [canonicalIds, freshness] = await Promise.all([
      this.getAllDrepIds(voterId),
      getVoteFreshness(this.voltaireDb, this.blockfrostService),
    ]);
    const [result] = await this.voltaireDb.query<DRepVotesQueryResult[]>(
      DREP_VOTES_SQL,
      [
        canonicalIds,
        filters.vote ?? null,
        filters.actionType ?? null,
        filters.status ?? null,
        itemsPerPage,
        (currentPage - 1) * itemsPerPage,
        freshness.chainEpoch,
      ],
    );
    return this.presentDRepVotesPage(
      result,
      currentPage,
      itemsPerPage,
      freshness,
    );
  }

  async locateDRepGovAction(
    voterId: string,
    actionId: string,
  ): Promise<DRepVoteLocation<DRepVotesPage>> {
    const gateway = this.blockfrostService?.gatewayDrepVotesEnabled === true;
    const load = async () => {
      if (gateway)
        return this.getGatewayDrepVotes(
          voterId,
          DREP_VOTES_PAGE_SIZE,
          0,
          {},
          actionId,
        );
      const [canonicalIds, freshness] = await Promise.all([
        this.getAllDrepIds(voterId),
        getVoteFreshness(this.voltaireDb, this.blockfrostService),
      ]);
      const [record] = await this.voltaireDb.query<DRepVotesQueryResult[]>(
        DREP_VOTES_LOCATE_SQL,
        [canonicalIds, freshness.chainEpoch, actionId],
      );
      return { record, freshness };
    };
    const { record: result, freshness } = await load();
    const itemsPerPage = DREP_VOTES_PAGE_SIZE;
    if (result.located_page === null) {
      return {
        actionId,
        found: false,
        currentPage: null,
        itemsPerPage,
        page: null,
      };
    }
    return {
      actionId,
      found: true,
      currentPage: result.located_page,
      itemsPerPage,
      page: await this.presentDRepVotesPage(
        result,
        result.located_page,
        itemsPerPage,
        freshness,
        gateway,
      ),
    };
  }

  private async getGatewayDrepVotes(
    voterId: string,
    limit: number,
    offset: number,
    filters: DRepVotesFilters,
    locate?: string,
  ) {
    const query = gatewayDrepVotesQuery(limit, offset, filters, locate);
    const payload = await this.blockfrostService.getGatewayDrepVotingData(
      'drep-voting-record',
      query,
      voterId,
    );
    return parseGatewayDrepVotes(payload, limit);
  }

  private async presentDRepVotesPage(
    result: DRepVotesQueryResult,
    currentPage: number,
    itemsPerPage: number,
    freshness: Awaited<ReturnType<typeof getVoteFreshness>>,
    gateway = false,
  ) {
    let totalsReason: 'registration_unavailable' | 'no_closed_actions' | null =
      null;
    if (result.registration_epoch === null)
      totalsReason = 'registration_unavailable';
    else if (result.totals?.actions === 0) totalsReason = 'no_closed_actions';
    // Do not mix this canonical snapshot with legacy tally data or its provider fallback.
    const tallies = gateway
      ? null
      : await loadGovernanceTallies(
          this.voltaireDb,
          this.blockfrostService,
          result.rows.map((row) => row.id),
        );
    return {
      data: result.rows.map((row) => ({
        ...mapDRepVote(row),
        ...tallies?.get(row.id),
      })),
      totalItems: result.total_items,
      currentPage,
      itemsPerPage,
      totalPages: Math.ceil(result.total_items / itemsPerPage),
      totals: result.totals,
      totalsReason,
      ...freshness,
    };
  }

  async getSingleDrepViaID(drepId: number) {
    const drep = await this.getByIdWithSignature(drepId);
    let drepVoterId;
    if (drep.length > 0) drepVoterId = drep[0].signature_drep_bech32;
    const drepCexplorer = await this.getDrepDetails(drepVoterId);

    const combinedResult = {
      ...drep[0],
      ...drepCexplorer,
    };

    if ((!drep || drep.length === 0) && (!drepCexplorer || !drepCexplorer)) {
      throw new NotFoundException('Drep not found!');
    }

    // Account for voting options
    if (
      combinedResult?.view?.includes('drep_always_abstain') ||
      combinedResult?.view?.includes('drep_always_no_confidence')
    ) {
      combinedResult['type'] = 'voting_option';
    } else {
      combinedResult['type'] = 'drep';
    }

    return combinedResult;
  }

  async getSingleDrepViaVoterIDOptimized(
    drepVoterId: string,
    includeProfileMetrics = false,
  ) {
    const canonicalId = await this.resolveDrepId(drepVoterId);

    if (!canonicalId) {
      throw new NotFoundException('DRep not found in database!');
    }

    // Get from enhanced dreps table
    const drepData = await this.voltaireDb.getRepository(Drep).findOne({
      where: { drepId: canonicalId },
    });

    if (!drepData) {
      throw new NotFoundException('DRep not found in database!');
    }

    // Get voltaire drep data (claimed profile info) and the live stake
    const [voltaireDrep, liveStakeRows, profileMetrics] = await Promise.all([
      this.getByVoterIdWithSignature(canonicalId),
      this.voltaireDb.query(LIVE_STAKE_FOR_DREP_SQL, [
        drepData.drepId,
        drepData.hex ?? '',
      ]),
      includeProfileMetrics
        ? this.getAllDrepIds(drepVoterId).then((ids) =>
            getProfileMetrics(
              this.voltaireDb,
              this.blockfrostService,
              ids,
              drepData.retired,
            ),
          )
        : Promise.resolve(undefined),
    ]);
    const liveStakeAda = sumLovelaceAsAda([
      liveStakeRows?.[0]?.live_stake_lovelace,
    ]);

    // Combine data from both sources
    const combinedResult = {
      // From enhanced dreps table
      view: drepData.drepId,
      chain_id: drepData.hex,
      delegation_vote_count: drepData.delegationVoteCount,
      voting_power: drepData.votingPowerAda,
      live_stake: liveStakeAda.toString(),
      epoch_no: drepData.snapshotEpochNo,
      profile_metrics: profileMetrics,
      retired: drepData.retired,
      active: drepData.active,
      metadata: drepData.metadata,
      metadata_url: drepData.metadata?.url || null,
      has_script: drepData.hasScript,
      given_name: drepData.metadata?.json_metadata?.body?.givenName || null,
      image_url:
        drepData.metadata?.json_metadata?.body?.image?.contentUrl || null,
      payment_address:
        drepData.metadata?.json_metadata?.body?.paymentAddress || null,
      objectives: drepData.metadata?.json_metadata?.body?.objectives || null,
      motivations: drepData.metadata?.json_metadata?.body?.motivations || null,
      qualifications:
        drepData.metadata?.json_metadata?.body?.qualifications || null,
      governance_vote_count: drepData.governanceVoteCount,
      // Set defaults for missing fields
      deposit: null,
      active_until: null,
      is_registered_as_sole_voter: false,
      stake_address: null,
      reg_address: null,
      // From voltaire drep (claimed profile)
      ...(voltaireDrep?.[0] || {}),
    };

    // Account for voting options
    if (
      combinedResult?.view?.includes('drep_always_abstain') ||
      combinedResult?.view?.includes('drep_always_no_confidence')
    ) {
      combinedResult['type'] = 'voting_option';
    } else if (combinedResult.has_script) {
      combinedResult['type'] = 'scripted';
    } else {
      combinedResult['type'] = 'drep';
    }

    return combinedResult;
  }

  async getSingleDrepViaVoterID(
    drepVoterId: string,
    includeProfileMetrics = false,
  ) {
    return await this.getSingleDrepViaVoterIDOptimized(
      drepVoterId,
      includeProfileMetrics,
    );
  }

  /**
   * Resolves a DRep ID to its canonical form in the database.
   * Handles CIP-105 (Short) to CIP-129 (Long) resolution via Hex fallback.
   */
  async resolveDrepId(voterId: string): Promise<string | null> {
    if (!voterId) return null;
    const directMatch = await this.voltaireDb.getRepository(Drep).findOne({
      where: { drepId: ILike(escapeLikePattern(voterId.trim())) },
      select: { drepId: true },
    });
    if (directMatch) return directMatch.drepId;

    const hex = this.drepCredentialHex(voterId);
    if (!hex) return null;
    const hexMatch = await this.voltaireDb
      .getRepository(Drep)
      .createQueryBuilder('drep')
      .where('LOWER(RIGHT(drep.hex, 56)) = LOWER(RIGHT(:hex, 56))', { hex })
      .getOne();
    return hexMatch?.drepId ?? null;
  }

  /** All stored CIP-105/CIP-129 aliases; database failures must not yield partial records. */
  async getAllDrepIds(voterId: string): Promise<string[]> {
    const ids = new Set<string>();
    if (voterId) ids.add(voterId);
    const hex = this.drepCredentialHex(voterId);
    if (hex) {
      const matches = await this.voltaireDb
        .getRepository(Drep)
        .createQueryBuilder('drep')
        .where('LOWER(RIGHT(drep.hex, 56)) = LOWER(RIGHT(:hex, 56))', { hex })
        .select('drep.drepId')
        .getMany();
      matches.forEach((match) => ids.add(match.drepId));
    }
    const canonical = await this.resolveDrepId(voterId);
    if (canonical) ids.add(canonical);
    return Array.from(ids);
  }

  private drepCredentialHex(voterId: string): string | null {
    try {
      const decoded = bech32.decode(voterId);
      const hex = Buffer.from(bech32.fromWords(decoded.words)).toString('hex');
      return hex.length >= 56 ? hex : null;
    } catch {
      return null;
    }
  }
}
