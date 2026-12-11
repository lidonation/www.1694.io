import {
  OWNED_CLAIMS_FROM_SQL,
  ownedProfileIds,
} from '../../common/profile-owner';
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
  mapDRepVote,
  type DRepVotesQueryResult,
} from 'src/governance/drep-votes';
import { getVoteFreshness } from 'src/governance/vote-freshness';
import { getProfileMetrics } from 'src/governance/profile-metrics';
import { drepProfileFields } from 'src/common/drep-profile-fields';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, Repository, ILike, In } from 'typeorm';
import { bech32 } from 'bech32';
import { Drep as VoltaireDrep } from 'src/entities/drep.entity';
import { Signature } from 'src/entities/signatures.entity';
import { Drep } from 'src/entities/governance/drep.entity';
import { ProposalVote } from 'src/entities/governance/proposal-vote.entity';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import {
  LIVE_STAKE_FOR_DREP_SQL,
  sumLovelaceAsAda,
} from 'src/governance/drep-stake.util';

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

  async getSessionClaimedProfiles(stakeKey: string) {
    if (!stakeKey) return [];
    return this.voltaireDb.query<
      {
        voterDRepBech32: string;
        voterStakeKey: string;
        claimedDRepId: number;
        claimedDRepBech32: string;
        voterSignatureType: string | null;
        voterSignatureKey: string | null;
        voterSignature: string | null;
        claimMethod: string;
      }[]
    >(
      `SELECT DISTINCT s."voterId" AS "voterDRepBech32", s."stakeKey" AS "voterStakeKey",
        s."drepId" AS "claimedDRepId", s.drep_bech32 AS "claimedDRepBech32",
        s.type AS "voterSignatureType", s."signatureKey" AS "voterSignatureKey",
        s.signature AS "voterSignature",
        CASE WHEN s."voterId" = s.drep_bech32 THEN 'hot_wallet' ELSE 'login_file' END AS "claimMethod"
       ${OWNED_CLAIMS_FROM_SQL}`,
      [stakeKey],
    );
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

  async getEpochParams() {
    try {
      const epochParams = await this.blockfrostService.getEpochParameters();
      return epochParams;
    } catch (error) {
      console.error('Error fetching epoch parameters from Blockfrost:', error);
      return [];
    }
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

  async getVoterProfileData(stakeKey: string) {
    return { delegation: null, registration: null };
  }

  /** Only anchors recorded on an on-chain DRep vote may be fetched for display. */
  async hasVoteAnchor(url: string, hash: string): Promise<boolean> {
    return parseGatewayVoteAnchor(
      await this.blockfrostService.getGatewayDrepVotingData(
        'drep-vote-anchor',
        new URLSearchParams({ url, hash }).toString(),
      ),
    );
  }

  async getDRepVotedGovActions(
    voterId: string,
    currentPage = 1,
    itemsPerPage = 5,
    filters: DRepVotesFilters = {},
  ) {
    const { record, freshness, history } = await this.getGatewayDrepVotes(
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
      history,
    );
  }

  async locateDRepGovAction(
    voterId: string,
    actionId: string,
  ): Promise<DRepVoteLocation<DRepVotesPage>> {
    const {
      record: result,
      freshness,
      history,
    } = await this.getGatewayDrepVotes(
      voterId,
      DREP_VOTES_PAGE_SIZE,
      0,
      {},
      actionId,
    );
    const itemsPerPage = DREP_VOTES_PAGE_SIZE;
    if (result.located_page === null) {
      return {
        actionId,
        found: false,
        history,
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
        history,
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
    history: ReturnType<typeof parseGatewayDrepVotes>['history'],
  ) {
    let totalsReason: 'registration_unavailable' | 'no_closed_actions' | null =
      null;
    if (result.registration_epoch === null)
      totalsReason = 'registration_unavailable';
    else if (result.totals?.actions === 0) totalsReason = 'no_closed_actions';
    return {
      data: result.rows.map(mapDRepVote),
      totalItems: result.total_items,
      currentPage,
      itemsPerPage,
      totalPages: Math.ceil(result.total_items / itemsPerPage),
      totals: result.totals,
      totalsReason,
      history,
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
      ...drepProfileFields(drepData.metadata?.json_metadata),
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
