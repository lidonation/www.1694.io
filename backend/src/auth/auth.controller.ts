import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  Post,
  Query,
} from '@nestjs/common';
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
  verifyWitnessSchema,
} from './auth.dto';
import type {
  CardanoSignerChallengeInput,
  CreateOAuthDto,
  LoginFileSignaturesInput,
  RefreshOAuthInput,
  UnifiedLoginDto,
  UpdateOAuthDto,
  VerifyDRepSignatureDto,
  VerifyWitnessInput,
} from './auth.dto';
import type { OAuthProviderType } from 'src/entities/oauth.entity';
import { ZodValidationPipe } from 'src/common/validation';
import {
  verifySignature,
  verifySignatureFromLoginFile,
  verifyTxWitness,
} from 'src/utils/cardano-utils';

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private cardanoSigner: CardanoSignerService,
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
  ) {
    try {
      return this.authService.unifiedLogin(payload);
    } catch (error) {
      console.error('Login error:', error);
      throw new HttpException(
        error?.message || 'Login failed',
        error?.status || 500,
      );
    }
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

  @Post('witnesses/verify')
  async verifyWitness(
    @Body(new ZodValidationPipe(verifyWitnessSchema))
    payload: VerifyWitnessInput,
  ) {
    return verifyTxWitness(payload);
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
