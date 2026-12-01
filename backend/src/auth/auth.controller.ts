import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from './guards/jwt.guard';
import {
  SESSION_COOKIE,
  sessionCookieOptions,
  type SessionInfo,
} from './session-cookie';
import { CardanoSignerService } from './cardano-signer.service';
import { AuthService } from './auth.service';
import {
  cardanoSignerChallengeSchema,
  createOAuthSchema,
  deleteOAuthQuerySchema,
  loginFileSignaturesSchema,
  oAuthProviderQuerySchema,
  oAuthProvidersQuerySchema,
  refreshOAuthSchema,
  unifiedLoginSchema,
  updateOAuthSchema,
  verifyDRepSignatureSchema,
} from './auth.dto';
import type {
  CardanoSignerChallengeInput,
  CreateOAuthDto,
  LoginFileSignaturesInput,
  RefreshOAuthInput,
  UnifiedLoginDto,
  UpdateOAuthDto,
  VerifyDRepSignatureDto,
} from './auth.dto';
import { ClaimService } from '../drep/claim.service';
import {
  verifyClaimProofSchema,
  type VerifyClaimProofInput,
} from '../drep/claim.contract';
import type { OAuthProviderType } from 'src/entities/oauth.entity';
import { ZodValidationPipe } from 'src/common/validation';
import {
  verifySignature,
  verifySignatureFromLoginFile,
} from 'src/utils/cardano-utils';

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private cardanoSigner: CardanoSignerService,
    private claimService: ClaimService,
  ) {}

  @Post('cardano-signer/challenge')
  async cardanoSignerChallenge(
    @Body(new ZodValidationPipe(cardanoSignerChallengeSchema))
    input: CardanoSignerChallengeInput,
  ) {
    return this.cardanoSigner.createChallenge(input);
  }

  @Post('login')
  async login(
    @Body(new ZodValidationPipe(unifiedLoginSchema)) payload: UnifiedLoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    try {
      const { access_token, ...body } =
        await this.authService.unifiedLogin(payload);
      response.setHeader('Cache-Control', 'no-store');
      response.cookie(SESSION_COOKIE, access_token, {
        ...sessionCookieOptions,
        maxAge: Math.max(0, Date.parse(body.session.expiresAt) - Date.now()),
      });
      return body;
    } catch (error) {
      console.error('Login error:', error);
      throw new HttpException(
        error?.message || 'Login failed',
        error?.status || 500,
      );
    }
  }

  @Post('logout')
  logout(@Res({ passthrough: true }) response: Response) {
    response.setHeader('Cache-Control', 'no-store');
    response.clearCookie(SESSION_COOKIE, sessionCookieOptions);
    return { success: true };
  }

  @Get('session')
  @UseGuards(JwtAuthGuard)
  session(
    @Req() request: Request & { user: SessionInfo },
    @Res({ passthrough: true }) response: Response,
  ): SessionInfo {
    response.setHeader('Cache-Control', 'no-store');
    const { stakeKey, loginMethod, expiresAt } = request.user;
    return { stakeKey, loginMethod, expiresAt };
  }

  @Post('signatures/verify')
  async verifySignature(
    @Body(new ZodValidationPipe(verifyDRepSignatureSchema))
    payload: VerifyDRepSignatureDto,
  ) {
    return verifySignature(payload);
  }

  @Post('login/verify-sigs')
  async verifySignatureFromLoginFile(
    @Body(new ZodValidationPipe(loginFileSignaturesSchema))
    { payload }: LoginFileSignaturesInput,
  ) {
    return verifySignatureFromLoginFile(payload);
  }
  @Post('login/link-sigs-to-drep')
  async linkSignaturesToDRep(
    @Body(new ZodValidationPipe(loginFileSignaturesSchema))
    { payload }: LoginFileSignaturesInput,
  ) {
    return verifySignatureFromLoginFile(payload);
  }

  @UseGuards(JwtAuthGuard)
  @Post('witnesses/verify')
  async verifyWitness(
    @Body(new ZodValidationPipe(verifyClaimProofSchema))
    { drepId, proof }: VerifyClaimProofInput,
    @Req() request: Request & { user: SessionInfo },
  ) {
    return this.claimService.verify(request.user.stakeKey, drepId, proof);
  }

  @Get('oauth/providers')
  async getOAuthProviders(
    @Query(new ZodValidationPipe(oAuthProvidersQuerySchema))
    { stakeKeyBech32 }: { stakeKeyBech32: string },
  ) {
    return this.authService.getOAuthProvidersByStakeKeyBech32(stakeKeyBech32);
  }

  @Get('oauth/provider')
  async getOAuthProvider(
    @Query(new ZodValidationPipe(oAuthProviderQuerySchema))
    {
      stakeKeyBech32,
      provider,
    }: {
      stakeKeyBech32: string;
      provider: OAuthProviderType;
    },
  ) {
    return this.authService.getOAuthProviderBy(provider, stakeKeyBech32);
  }

  @Get('oauth/provider/check')
  async getOAuthProviderCheck(
    @Query(new ZodValidationPipe(oAuthProviderQuerySchema))
    {
      stakeKeyBech32,
      provider,
    }: {
      stakeKeyBech32: string;
      provider: OAuthProviderType;
    },
  ) {
    return this.authService.getOAuthProviderCheck(stakeKeyBech32, provider);
  }

  @Post('oauth/add')
  async addOAuthProvider(
    @Body(new ZodValidationPipe(createOAuthSchema))
    addOAuthPayload: CreateOAuthDto,
  ) {
    return this.authService.addOAuthProvider(addOAuthPayload);
  }

  @Post('oauth/refresh')
  async initiateRefreshOAuth(
    @Body(new ZodValidationPipe(refreshOAuthSchema))
    refreshOAuthPayload: RefreshOAuthInput,
  ) {
    return this.authService.refreshOAuthProvider(refreshOAuthPayload);
  }

  @Post('oauth/update')
  async updateOAuthProvider(
    @Body(new ZodValidationPipe(updateOAuthSchema))
    updateOAuthPayload: UpdateOAuthDto,
  ) {
    return this.authService.updateOAuthProvider(updateOAuthPayload);
  }

  @Delete('oauth/delete')
  async deleteOAuthProvider(
    @Query(new ZodValidationPipe(deleteOAuthQuerySchema))
    {
      stakeKeyBech32,
      providerId,
    }: {
      stakeKeyBech32: string;
      providerId: number;
    },
  ) {
    return this.authService.deleteOAuthProvider(stakeKeyBech32, providerId);
  }
}
