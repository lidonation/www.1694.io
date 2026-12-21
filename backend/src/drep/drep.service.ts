import { GatewayActions } from '../governance/gateway-actions';
import { titleVotesPage } from './drep-votes-titles';
import { readDrepRetirement } from './drep-retirement';
import { readProfileDelegatorCount } from './profile-delegator-count';
import { liveStakeFor, loadLiveStake } from '../governance/gateway-live-stake';
import {
  formatLovelaceAsAda,
  lovelaceAsAdaOrNull,
} from '../governance/drep-stake.util';
import type { DrepMatches } from '../governance/drep-match.contract';
import { readDRepRationaleRate } from '../governance/drep-rationale-rate';
import type { DRepRationaleRate } from '../common/drep-scorecard.types';
import { DRep } from '@emurgo/cardano-serialization-lib-nodejs';
import type { TimelineOptions } from '../common/drep-timeline.types';
import { fetchVoteRationale } from './vote-rationale';
import type { DRepVotesFilters } from 'src/common/drep-votes.types';
import { cachedChainEpoch } from 'src/governance/profile-metrics';
import { isVotingOption } from 'src/governance/drep-stake.util';
import {
  readProfileParticipation,
  unavailableParticipation,
} from 'src/governance/profile-participation';
import { MetadataFetcher, MetadataFetchError } from './metadata-fetcher';
import { unverifiedDrepName } from './unverified-drep-name';
import { hostedMetadataSchema } from './metadata-document.schema';
import {
  gatewayDrepProfile,
  publicGatewayProfile,
  recoverGatewayDrepMetadata,
} from './gateway-drep-profile';
import {
  Optional,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createDrepDto, ValidateMetadataDTO } from 'src/dto';
import * as blake from 'blakejs';
import { HttpService } from '@nestjs/axios';
import { from } from 'rxjs';
import {
  IPFSResponse,
  MetadataValidationStatus,
  ValidateMetadataResult,
} from 'src/common/types';
import { BlockfrostService } from 'src/blockfrost/blockfrost.service';
import { JsonLd } from 'jsonld/jsonld-spec';
import { Response } from 'express';
import { Signature } from 'src/entities/signatures.entity';
import { MiscellaneousService } from 'src/miscellaneous/miscellaneous.service';
import { DRepRepository } from 'src/repository/voltaire/dRep.repository';
import { NoteRepository } from 'src/repository/voltaire/note.repository';
import { IpfsService } from 'src/ipfs/ipfs.service';
import { SignatureRepository } from 'src/repository/voltaire/signature.repository';
import { ReactionRepository } from 'src/repository/voltaire/reactions.repository';
import { CommentRepository } from 'src/repository/voltaire/comment.repository';
import { GovernanceService } from 'src/governance/governance.service';
import { ClaimService } from './claim.service';
import type { ClaimDrepInput } from './claim.contract';
import { readDRepDelegators } from '../governance/gateway-drep-delegators';
import type { DelegatorsQuery } from './drep.schemas';
import { getProfileMetrics } from '../governance/profile-metrics';

@Injectable()
export class DrepService {
  constructor(
    private readonly drepRepository: DRepRepository,
    private readonly governanceService: GovernanceService,
    private readonly noteRepository: NoteRepository,
    private readonly reactionsRepository: ReactionRepository,
    private readonly commentRepository: CommentRepository,
    private readonly signatureRepository: SignatureRepository,
    private readonly httpService: HttpService,
    private readonly ipfsService: IpfsService,
    private readonly blockfrostService: BlockfrostService,
    private readonly miscService: MiscellaneousService,
    private readonly metadataFetcher: MetadataFetcher,
    private readonly claimService: ClaimService,
    @Optional() private readonly gatewayActions?: GatewayActions,
  ) {}

  async getAllDReps(
    query?: string,
    currentPage?: number,
    itemsPerPage?: number,
    sort?: string,
    order?: string,
    onChainStatus?: 'active' | 'inactive',
    campaignStatus?: 'claimed' | 'unclaimed',
    includeRetired?: true | false,
    type?: 'has_script',
    matches?: DrepMatches,
  ) {
    const result = await this.governanceService.getAllDReps(
      query || '',
      currentPage || 1,
      itemsPerPage || 24,
      sort,
      order,
      onChainStatus,
      campaignStatus,
      includeRetired ?? false,
      type,
      matches,
    );

    return {
      data: result.data,
      ...(matches !== undefined ? { matchEligible: true as const } : {}),
      totalItems: result.pagination.total,
      currentPage: result.pagination.page,
      itemsPerPage: result.pagination.perPage,
      totalPages: result.pagination.totalPages,
      updatedAt: result.updatedAt,
      epoch: result.epoch,
      chainEpoch: result.chainEpoch,
    };
  }

  /** The on-chain profile comes from the gateway; the app's own claim data is merged in. */
  async getSingleDrepViaVoterID(drepVoterId: string) {
    const [profile, claim] = await Promise.all([
      gatewayDrepProfile(this.blockfrostService, drepVoterId),
      this.drepRepository
        .getProfileClaim(drepVoterId)
        .catch((error: unknown): undefined => {
          Logger.warn(
            `Profile claim lookup failed; serving the chain profile only: ${error instanceof Error ? error.message : 'unknown error'}`,
          );
          return undefined;
        }),
    ]);
    if (profile.status === 'not-found')
      throw new NotFoundException('DRep not found');
    if (profile.status !== 'found')
      throw new ServiceUnavailableException(
        'DRep lookup is temporarily unavailable',
      );
    const [profileMetrics, live, delegatorCount, [metadata, unverifiedName]] =
      await Promise.all([
        getProfileMetrics(
          this.blockfrostService,
          profile.detail.drep_id,
          profile.detail.retired,
        ),
        loadLiveStake(this.blockfrostService),
        readProfileDelegatorCount(
          this.blockfrostService,
          profile.detail.drep_id,
        ),
        recoverGatewayDrepMetadata(profile, this.metadataFetcher).then(
          async (metadata) =>
            [
              metadata,
              metadata.status === 'invalid' && metadata.anchor
                ? await unverifiedDrepName(
                    this.metadataFetcher,
                    metadata.anchor.url,
                  )
                : null,
            ] as const,
        ),
      ]);
    const stake = liveStakeFor(live, profile.detail.drep_id);
    const previous =
      stake?.epoch === profileMetrics.current_epoch &&
      stake?.previous_epoch?.epoch === profileMetrics.previous_epoch?.epoch
        ? stake?.previous_epoch
        : undefined;
    return {
      ...publicGatewayProfile(
        { ...profile, metadata },
        {
          ...claim,
          view: drepVoterId,
          profile_metrics: {
            ...profileMetrics,
            ...(previous
              ? {
                  previous_epoch: {
                    ...profileMetrics.previous_epoch,
                    live_stake: lovelaceAsAdaOrNull(previous.lovelace),
                    live_stake_as_of: previous.as_of,
                  },
                }
              : {}),
          },
        },
      ),
      delegation_vote_count: delegatorCount,
      ...(unverifiedName ? { unverified_name: unverifiedName } : {}),
      ...(stake
        ? {
            live_stake: formatLovelaceAsAda(BigInt(stake.lovelace)),
            live_stake_as_of: stake.as_of,
          }
        : {}),
    };
  }

  async verifyOwnership(
    voterId: string,
    drepId: string,
  ): Promise<{ result: boolean; message: string; signatures?: Signature[] }> {
    try {
      if (!voterId || !drepId) {
        return {
          result: false,
          message: 'Too few arguments',
        };
      }

      const res = await this.drepRepository.verifyOwnership(voterId, drepId);

      if (voterId === drepId) {
        return {
          result: true,
          message: 'Ownership verified',
          signatures: res,
        };
      }

      if (!res) {
        return {
          result: false,
          message: 'No signature found for this voterId',
        };
      }

      if (!res.some((signature) => signature.drep_bech32 == drepId)) {
        return {
          result: false,
          message: 'Ownership verification failed',
          signatures: res,
        };
      }

      return {
        result: true,
        message: 'Ownership verified',
        signatures: Array.isArray(res) ? res : [res],
      };
    } catch (error) {
      throw new HttpException(
        'Failed to verify ownership',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  getDrepTimelineFigures(voterId: string) {
    return this.governanceService.getDRepTimelineFigures(voterId);
  }

  getDrepTimelineWithMinItems({
    voterId,
    ...options
  }: TimelineOptions & { voterId: string }) {
    return from(this.governanceService.getDRepTimeline(voterId, options));
  }

  async registerDrep(claim: ClaimDrepInput, stakeKey: string) {
    try {
      const { profileId } = await this.claimService.claim(stakeKey, claim);
      const ids = [{ id: profileId }];
      return {
        insertedDrep: { identifiers: ids, generatedMaps: [], raw: ids },
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      Logger.error('Failed to commit DRep claim');
      throw new HttpException(
        'Failed to register DRep',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getRegistrationParameters() {
    try {
      return await this.blockfrostService.getEpochParameters();
    } catch {
      throw new ServiceUnavailableException(
        'Live protocol parameters unavailable',
      );
    }
  }

  async getEpochParams() {
    try {
      return await this.blockfrostService.getEpochParameters();
    } catch (error) {
      console.error('Blockfrost API call failed:', error);
      try {
        // Fallback to drep repository
        const fallbackResponse = await this.drepRepository.getEpochParams();
        if (fallbackResponse) {
          const modifiedRes = {
            ...fallbackResponse[0],
            nonce: String(fallbackResponse[0]?.nonce).slice(2),
            hash: String(fallbackResponse[0]?.hash).slice(2),
          };
          return modifiedRes;
        }
        return null;
      } catch (fallbackError) {
        console.error('Fallback to drep repository failed:', fallbackError);
        throw fallbackError;
      }
    }
  }

  async getDrepDelegatorsPage(
    drepVoterId: string,
    { after, order, limit }: DelegatorsQuery,
  ) {
    const [page, currentEpoch] = await Promise.all([
      readDRepDelegators(this.blockfrostService, drepVoterId, {
        after,
        order,
        limit,
      }),
      cachedChainEpoch(this.blockfrostService),
    ]);
    return { ...page, currentEpoch };
  }

  async updateDrepInfo(drepId: number, drep: createDrepDto, stakeKey: string) {
    const foundDrep = await this.drepRepository.findById(drepId);

    if (!foundDrep?.length) {
      throw new NotFoundException('Drep to be updated not found!');
    }
    if (!(await this.drepRepository.isProfileOwner(drepId, stakeKey)))
      throw new ForbiddenException('Only the profile owner can edit it');

    // Clean up the DTO
    delete drep.signatures;
    delete drep.stake_addr;
    delete drep.voter_id;
    delete drep.drep_bech32;

    const updatedDrep = Object.keys(drep).reduce((acc, key) => {
      let value = drep[key];
      try {
        value = JSON.parse(value);
      } catch (e) {
        // ignore
      }
      return { ...acc, [key]: value };
    }, {});

    return this.drepRepository.updateDrep(drepId, updatedDrep);
  }

  async validateMetadata({
    hash,
    url,
  }: ValidateMetadataDTO): Promise<ValidateMetadataResult> {
    try {
      const bytes = await this.metadataFetcher.fetch(url);
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        hostedMetadataSchema.parse(JSON.parse(text));
      } catch {
        return {
          valid: false,
          status: MetadataValidationStatus.INCORRECT_FORMAT,
        };
      }
      if (blake.blake2bHex(bytes, undefined, 32) !== hash.toLowerCase()) {
        return { valid: false, status: MetadataValidationStatus.INVALID_HASH };
      }
      return { valid: true };
    } catch (error) {
      const status =
        error instanceof MetadataFetchError
          ? error.status
          : MetadataValidationStatus.URL_NOT_FOUND;
      // Log the reason only: the URL is user-supplied and may carry secrets.
      const reason =
        error instanceof MetadataFetchError
          ? error.status
          : String(
              (error as NodeJS.ErrnoException)?.code ??
                (error as Error)?.name ??
                'unknown',
            );
      Logger.warn(
        `Metadata fetch failed (${reason}); returned ${status}`,
        DrepService.name,
      );
      return { valid: false, status };
    }
  }

  async saveMetadata(metadata: unknown) {
    // Create a new metadata record in IPFS
    const { ipfs_hash, state } = await this.saveMetadataToIPFS(metadata);
    return { content: ipfs_hash, state };
  }

  async saveMetadataToIPFS(metadata: unknown): Promise<IPFSResponse> {
    try {
      return await this.ipfsService.uploadAttachmentToIPFS(
        Buffer.from(
          typeof metadata === 'string' ? metadata : JSON.stringify(metadata),
          'utf8',
        ),
      );
    } catch (error) {
      console.error(error);
      throw error;
    }
  }

  async getMetadataFromIPFS(hash: string, res: Response): Promise<JsonLd> {
    try {
      return await this.ipfsService.getAttachmentFromIPFS(hash, res);
    } catch (error) {
      console.error(error);
      throw new HttpException(error, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  getRetirementDetails(voterId: string) {
    return readDrepRetirement(this.blockfrostService, voterId);
  }

  async isDrepRegistered(voterId: string) {
    const profile = await gatewayDrepProfile(this.blockfrostService, voterId);
    if (profile.status === 'unavailable')
      throw new ServiceUnavailableException(
        'DRep registration could not be read',
      );
    return {
      registered: profile.status === 'found' && !profile.detail.retired,
      ...(profile.status === 'found' &&
        profile.detail.retired && { retired: true }),
      deposit: null,
      view: voterId,
    };
  }

  async getMetadata(voterId: string) {
    const profile = await gatewayDrepProfile(this.blockfrostService, voterId);
    if (profile.status === 'not-found') return null;
    if (profile.status !== 'found')
      throw new ServiceUnavailableException('Profile details could not load');
    const metadata = await recoverGatewayDrepMetadata(
      profile,
      this.metadataFetcher,
    );
    switch (metadata.status) {
      case 'loaded':
        return metadata.document;
      case 'none':
      case 'missing':
        return null;
      case 'invalid':
        throw new UnprocessableEntityException(
          'Published details are malformed',
        );
      default:
        throw new ServiceUnavailableException('Profile details could not load');
    }
  }

  async getVoltaireDRepViaVoterID(drepVoterId: string) {
    return this.drepRepository.getVoltaireDRepViaVoterID(drepVoterId);
  }

  async getVoterProfileData(stakeKey: string) {
    try {
      const stakeKeyInfo =
        await this.blockfrostService.getStakeAddressInfo(stakeKey);

      const profileData =
        await this.drepRepository.getVoterProfileData(stakeKey);

      if (!profileData.delegation) {
        return {
          walletBalance: stakeKeyInfo?.controlled_amount ?? null,
          delegatedToDRepView: null,
          delegatedToDRepRaw: null,
          delegatedToVotingPower: null,
          has_script: false,
          delegatedToIsRegistered: false,
          isDrep: false,
        };
      }

      if (!profileData.registration) {
        return {
          walletBalance: stakeKeyInfo?.controlled_amount ?? null,
          delegatedToDRepView: profileData.delegation.drep_view,
          delegatedToDRepRaw: profileData.delegation.drep_raw,
          delegatedToVotingPower: profileData.delegation.voting_power,
          has_script: profileData.delegation.has_script,
          delegatedToIsRegistered: false,
          isDrep: false,
        };
      }

      const isDrep =
        profileData.registration.stake_address_id ===
        profileData.delegation.stake_address_id;

      if (!isDrep) {
        return {
          walletBalance: stakeKeyInfo?.controlled_amount ?? null,
          delegatedToDRepView: profileData.delegation.drep_view,
          delegatedToDRepRaw: profileData.delegation.drep_raw,
          delegatedToVotingPower: profileData.delegation.voting_power,
          has_script: profileData.delegation.has_script,
          delegatedToIsRegistered:
            profileData.registration.deposit === null ||
            profileData.registration.deposit > 0,
          isDrep: false,
        };
      }

      return {
        walletBalance: stakeKeyInfo?.controlled_amount ?? null,
        selfDRepView: profileData.registration.view,
        selfDRepRaw: profileData.registration.raw,
        selfVotingPower: profileData.registration.voting_power,
        has_script: profileData.delegation.has_script,
        selfIsRegistered:
          profileData.registration.deposit === null ||
          profileData.registration.deposit > 0,
        isDrep,
      };
    } catch (error) {
      console.error('Error in getVoterProfileData:', error);
      return {
        isDrep: false,
        error: 'Failed to retrieve DRep profile data',
      };
    }
  }

  async getSessionClaimedProfiles(stakeKey: string) {
    return this.drepRepository.getSessionClaimedProfiles(stakeKey);
  }

  async getClaimedProfiles(voterId: string) {
    return this.drepRepository.getClaimedProfiles(voterId);
  }

  async getRationaleRate(voterId: string): Promise<DRepRationaleRate> {
    if (!/^drep(?:_script)?1[a-z0-9]{51,53}$/.test(voterId))
      throw new NotFoundException();
    let decoded: DRep;
    try {
      decoded = DRep.from_bech32(voterId);
    } catch {
      throw new NotFoundException();
    }
    let voter: string;
    try {
      voter = decoded.to_bech32(true);
    } finally {
      decoded.free();
    }
    try {
      return await readDRepRationaleRate(this.blockfrostService, voter);
    } catch (error) {
      if (!(error instanceof HttpException))
        Logger.warn(
          `DRep rationale rate unavailable (${error instanceof Error ? error.message : 'unknown error'})`,
          DrepService.name,
        );
      throw new ServiceUnavailableException('DRep rationale rate unavailable');
    }
  }

  async getGovernanceParticipation(voterId: string) {
    if (isVotingOption(voterId))
      return unavailableParticipation('automatic_option');
    try {
      return await readProfileParticipation(this.blockfrostService, voterId);
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 400)
        throw error;
      throw new HttpException(
        { participation: null, reason: 'lookup_failed' },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  async getVoteRationale(url: string, hash: string): Promise<unknown> {
    if (!(await this.drepRepository.hasVoteAnchor(url, hash)))
      throw new NotFoundException('Vote rationale not found');
    return fetchVoteRationale(this.metadataFetcher, url, hash);
  }

  async locateDRepGovAction(voterId: string, actionId: string) {
    try {
      const located = await this.drepRepository.locateDRepGovAction(
        voterId,
        actionId,
      );
      return 'page' in located && located.page
        ? {
            ...located,
            page: await titleVotesPage(this.gatewayActions, located.page),
          }
        : located;
    } catch (cause) {
      Logger.error(
        'DRep vote locator lookup failed',
        cause instanceof Error ? cause.stack : String(cause),
        DrepService.name,
      );
      throw new ServiceUnavailableException(
        'Voting record lookup temporarily unavailable',
        { cause },
      );
    }
  }

  async getDRepVotedGovActions(
    voterId: string,
    currentPage: number,
    itemsPerPage: number,
    filters: DRepVotesFilters = {},
  ) {
    return titleVotesPage(
      this.gatewayActions,
      await this.drepRepository.getDRepVotedGovActions(
        voterId,
        currentPage,
        itemsPerPage,
        filters,
      ),
    );
  }
}
