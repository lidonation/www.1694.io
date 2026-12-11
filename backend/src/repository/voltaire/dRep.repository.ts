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
import {
  mapDRepVote,
  type DRepVotesQueryResult,
} from 'src/governance/drep-votes';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { bech32 } from 'bech32';
import { Drep as VoltaireDrep } from 'src/entities/drep.entity';
import { Signature } from 'src/entities/signatures.entity';
import { Drep } from 'src/entities/governance/drep.entity';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { drepIdAliases } from 'src/governance/timeline-aliases';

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
    freshness: {
      updatedAt: string | null;
      epoch: number | null;
      chainEpoch: number | null;
    },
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

  /** The app's claim of one DRep, matched on every encoding of its credential. */
  async getProfileClaim(
    voterId: string,
  ): Promise<Record<string, unknown> | undefined> {
    const [claim] = await this.createQueryBuilder('drep')
      .leftJoinAndSelect('signature', 'signature', 'signature.drepId = drep.id')
      .where('signature.drep_bech32 IN (:...ids)', {
        ids: drepIdAliases(voterId),
      })
      .getRawMany<Record<string, unknown>>();
    return claim;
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
