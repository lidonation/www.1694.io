import { GovernanceSessionService } from '../auth/governance-session.service';
import { GOVERNANCE_COOKIE } from '../auth/governance-session.contract';
import { singleCookie } from '../auth/session-cookie';
import { DrepMatchService } from './drep-match.service';
import type { VoteRationaleQuery } from './drep.schemas';
import { PROFILE_LIMITS } from 'src/common/profile-limits';
import { MetadataRateGuard } from './metadata-rate.guard';
import {
  Body,
  Header,
  HttpException,
  Req,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  createDrepSchema,
  saveMetadataSchema,
  validateMetadataSchema,
} from 'src/dto';
import type {
  createDrepDto,
  SaveMetadataInput,
  ValidateMetadataDTO,
} from 'src/dto';
import { ZodValidationPipe } from 'src/common/validation';
import {
  delegatorsQuerySchema,
  drepActivityQuerySchema,
  drepIdParam,
  govActionsVotesQuerySchema,
  govActionsVotesLocateQuerySchema,
  voteRationaleQuerySchema,
  listDRepsQuerySchema,
  mediaQuerySchema,
  verifyOwnershipQuerySchema,
  voterIdParam,
} from './drep.schemas';
import type {
  DelegatorsQuery,
  DRepActivityQuery,
  ListDRepsQuery,
  PageQuery,
  VotesLocateQuery,
} from './drep.schemas';
import { DrepService } from './drep.service';
import { VoterService } from 'src/voter/voter.service';
import { Delegation } from 'src/common/types';
import { lastValueFrom } from 'rxjs';
import { Response, type Request } from 'express';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt.guard';
import { DrepMediaService } from './drep-media.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt.guard';
import type { SessionInfo } from 'src/auth/session-cookie';
import { ClaimService } from './claim.service';
import {
  claimChallengeSchema,
  claimDrepSchema,
  type ClaimChallengeInput,
  type ClaimDrepInput,
} from './claim.contract';

type SessionRequest = Request & { user: SessionInfo };

@Controller('dreps')
export class DrepController {
  constructor(
    private drepService: DrepService,
    private voterService: VoterService,
    private readonly media: DrepMediaService,
    private claimService: ClaimService,
    private readonly sessions: GovernanceSessionService,
    private readonly match: DrepMatchService,
  ) {}
  @Get('')
  async getAll(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
    @Query(new ZodValidationPipe(listDRepsQuerySchema))
    {
      s,
      page,
      perPage,
      sort,
      includeMatch,
      order,
      onChainStatus,
      campaignStatus,
      includeRetired,
      type,
    }: ListDRepsQuery,
  ) {
    let matches: Awaited<ReturnType<DrepMatchService['read']>>;
    if (includeMatch || sort === 'match') {
      response.setHeader('Cache-Control', 'private, no-store');
      response.vary('Cookie');
      if (singleCookie(request, GOVERNANCE_COOKIE)) {
        const session = await this.sessions
          .require(request, 'delegator')
          .catch((error: unknown) => {
            if (
              error instanceof HttpException &&
              [401, 403].includes(error.getStatus())
            )
              return undefined;
            throw error;
          });
        if (session) matches = await this.match.read(session.credential);
      }
    }
    return this.drepService.getAllDReps(
      s,
      page,
      perPage,
      sort,
      order,
      onChainStatus,
      campaignStatus,
      includeRetired === 'true',
      type as 'has_script',
      ...(matches ? ([matches] as const) : []),
    );
  }

  @Get('metadata/limits')
  getProfileLimits() {
    return PROFILE_LIMITS;
  }

  @Get('my-claimed-profiles')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  getMyClaimedProfiles(@Req() request: SessionRequest) {
    return this.drepService.getSessionClaimedProfiles(request.user.stakeKey);
  }

  @Get('verify-ownership')
  verifyDrepOwnership(
    @Query(new ZodValidationPipe(verifyOwnershipQuerySchema))
    { voterId, drepId }: { voterId: string; drepId: string },
  ) {
    return this.drepService.verifyOwnership(voterId, drepId);
  }

  @Get('registration/parameters')
  @Header('Cache-Control', 'no-store')
  getRegistrationParameters() {
    return this.drepService.getRegistrationParameters();
  }

  @Get('epochs/latest/parameters')
  getEpochParams() {
    return this.drepService.getEpochParams();
  }

  @Get('/media')
  // Holds for errors; replaced once there is a picture to cache.
  @Header('Cache-Control', 'no-store')
  async getMedia(
    @Res() res: Response,
    @Query(new ZodValidationPipe(mediaQuerySchema))
    { assetUrl }: { assetUrl: string },
  ) {
    const { bytes, immutable } = await this.media.read(assetUrl);
    res
      .set({
        'Content-Type': 'image/webp',
        'Cache-Control': immutable
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=86400',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
      })
      .send(bytes);
  }

  @Get(':voterId/retirement')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  getRetirementDetails(
    @Param('voterId', new ZodValidationPipe(voterIdParam)) voterId: string,
  ) {
    return this.drepService.getRetirementDetails(voterId);
  }

  @Get(':voterId/voter')
  async getSingleViaVoterId(
    @Param('voterId', new ZodValidationPipe(voterIdParam)) voterId: string,
  ) {
    return this.drepService.getSingleDrepViaVoterID(voterId);
  }

  @Get(':voterId/activity/figures')
  @Header('Cache-Control', 'public, no-cache')
  getDrepActivityFigures(
    @Param('voterId', new ZodValidationPipe(voterIdParam)) voterId: string,
  ) {
    return this.drepService.getDrepTimelineFigures(voterId);
  }

  @Get(':voterId/activity')
  @UseGuards(OptionalJwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  @Header('Vary', 'Cookie')
  async getDrepActivity(
    @Param('voterId', new ZodValidationPipe(voterIdParam)) voterId: string,
    @Query(new ZodValidationPipe(drepActivityQuerySchema))
    query: DRepActivityQuery,
    @Req() request: Request & { user?: { stakeKey?: string } },
  ) {
    return lastValueFrom(
      this.drepService.getDrepTimelineWithMinItems({
        voterId,
        ...query,
        readerStakeKey: request.user?.stakeKey,
      }),
    );
  }

  @Get('session-claim')
  @Header('Cache-Control', 'private, no-store')
  async sessionClaimStatus(@Req() request: Request) {
    const { credential } = await this.sessions.require(request, 'drep');
    return this.claimService.sessionClaimStatus(credential);
  }

  @Post('session-claim')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  async sessionClaim(
    @Body(new ZodValidationPipe(claimChallengeSchema))
    { drepId }: ClaimChallengeInput,
    @Req() request: SessionRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const role = await this.sessions.require(request, 'drep');
    const result = await this.claimService.claimWithSession(
      request.user.stakeKey,
      drepId,
      role.credential,
    );
    const expires = Math.min(
      Date.parse(role.expiresAt),
      Date.parse(request.user.expiresAt),
    );
    const lifetime = Math.floor((expires - Date.now()) / 1000);
    if (lifetime > 0)
      await this.sessions.issueLinkedRoles(
        {
          drepId: result.signature.drep_bech32,
          stakeKey: request.user.stakeKey,
        },
        'drep',
        lifetime,
        response,
      );
    return { profileId: result.profileId };
  }

  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  @Post('claim-challenge')
  challenge(
    @Body(new ZodValidationPipe(claimChallengeSchema))
    { drepId }: ClaimChallengeInput,
    @Req() request: SessionRequest,
  ) {
    return this.claimService.issue(request.user.stakeKey, drepId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('new')
  create(
    @Body(new ZodValidationPipe(claimDrepSchema)) claim: ClaimDrepInput,
    @Req() request: SessionRequest,
  ) {
    return this.drepService.registerDrep(claim, request.user.stakeKey);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/update')
  updateDetails(
    @Param('id', new ZodValidationPipe(drepIdParam)) drepId: number,
    @Body(new ZodValidationPipe(createDrepSchema)) drep: createDrepDto,
    @Req() request: SessionRequest,
  ) {
    return this.drepService.updateDrepInfo(drepId, drep, request.user.stakeKey);
  }

  @Get(':voterId/metadata')
  getMetadata(
    @Param('voterId', new ZodValidationPipe(voterIdParam)) voterId: string,
  ) {
    return this.drepService.getMetadata(voterId);
  }

  @UseGuards(JwtAuthGuard, MetadataRateGuard)
  @Post('metadata/validate')
  validateMetadata(
    @Body(new ZodValidationPipe(validateMetadataSchema))
    metadataBody: ValidateMetadataDTO,
  ) {
    return this.drepService.validateMetadata(metadataBody);
  }

  @UseGuards(JwtAuthGuard)
  @Post('metadata/save')
  saveMetadata(
    @Body(new ZodValidationPipe(saveMetadataSchema))
    { metadata }: SaveMetadataInput,
  ) {
    return this.drepService.saveMetadata(metadata);
  }

  @Get(':voterId/is-registered')
  isRegistered(
    @Param('voterId', new ZodValidationPipe(voterIdParam)) voterId: string,
  ) {
    return this.drepService.isDrepRegistered(voterId);
  }

  @Get(':voterId/delegators')
  getDrepDelegators(
    @Param('voterId', new ZodValidationPipe(voterIdParam)) voterId: string,
    @Query(new ZodValidationPipe(delegatorsQuerySchema))
    query: DelegatorsQuery,
  ) {
    return this.drepService.getDrepDelegatorsPage(voterId, query);
  }

  @Get('vote-rationale')
  getVoteRationale(
    @Query(new ZodValidationPipe(voteRationaleQuerySchema))
    { url, hash }: VoteRationaleQuery,
  ) {
    return this.drepService.getVoteRationale(url, hash);
  }

  @Get(':voterId/gov-actions-votes/locate')
  @Header('Cache-Control', 'no-store')
  locateDRepGovAction(
    @Param('voterId', new ZodValidationPipe(voterIdParam)) voterId: string,
    @Query(new ZodValidationPipe(govActionsVotesLocateQuerySchema))
    { actionId }: VotesLocateQuery,
  ) {
    return this.drepService.locateDRepGovAction(voterId, actionId);
  }

  @Get(':voterId/gov-actions-votes')
  getDRepGovActionsVotes(
    @Param('voterId', new ZodValidationPipe(voterIdParam)) voterId: string,
    @Query(new ZodValidationPipe(govActionsVotesQuerySchema))
    { page, perPage, ...filters }: PageQuery,
  ) {
    return this.drepService.getDRepVotedGovActions(
      voterId,
      page,
      perPage,
      filters,
    );
  }

  @Get(':stakeKey/profile-data')
  getVoterProfileData(
    @Param('stakeKey', new ZodValidationPipe(voterIdParam)) stakeKey: string,
  ) {
    return this.drepService.getVoterProfileData(stakeKey);
  }

  @Get(':voterId/claimed-profiles')
  getClaimedProfiles(
    @Param('voterId', new ZodValidationPipe(voterIdParam)) voterId: string,
  ) {
    return this.drepService.getClaimedProfiles(voterId);
  }

  @Get(':voterId/rationale-rate')
  @Header('Cache-Control', 'no-store')
  getRationaleRate(
    @Param('voterId', new ZodValidationPipe(voterIdParam)) voterId: string,
  ) {
    return this.drepService.getRationaleRate(voterId);
  }

  @Get(':voterId/governance-participation')
  getGovernanceParticipation(
    @Param('voterId', new ZodValidationPipe(voterIdParam)) voterId: string,
  ) {
    return this.drepService.getGovernanceParticipation(voterId);
  }
}
