import { ClaimService } from '../drep/claim.service';
import { ClaimProof } from '../drep/claim.contract';
import { JwtAuthGuard } from './guards/jwt.guard';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  Post,
  Query,
  Req,
  UseGuards,
  ParseIntPipe,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import {
  CreateOAuthDto,
  UnifiedLoginDto,
  UpdateOAuthDto,
  VerifyDRepSignatureDto,
} from './auth.dto';
import { OAuthProviderType } from 'src/entities/oauth.entity';
import {
  verifySignature,
  verifySignatureFromLoginFile,
} from 'src/utils/cardano-utils';

import { StoredProviderGuard } from './guards/stored-provider.guard';
import { SessionUser } from './session.contract';
import { Request } from 'express';

type SessionRequest = Request & { user: SessionUser };

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    private claimService: ClaimService,
  ) {}

  @Post('login')
  async login(@Body() payload: UnifiedLoginDto) {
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
  async verifySignature(@Body() payload: VerifyDRepSignatureDto) {
    return verifySignature(payload);
  }

  @Post('login/verify-sigs')
  async verifySignatureFromLoginFile(
    @Body('payload')
    payload: Omit<VerifyDRepSignatureDto, 'address'>['signatures'],
  ) {
    return verifySignatureFromLoginFile(payload);
  }
  @Post('login/link-sigs-to-drep')
  async linkSignaturesToDRep(
    @Body('payload')
    payload: Omit<VerifyDRepSignatureDto, 'address'>['signatures'],
  ) {
    return verifySignatureFromLoginFile(payload);
  }

  @UseGuards(JwtAuthGuard)
  @Post('witnesses/verify')
  async verifyWitness(
    @Body() payload: { drepId: string; proof: ClaimProof },
    @Req() request: SessionRequest,
  ) {
    return this.claimService.verify(
      request.user.stakeKey,
      payload.drepId,
      payload.proof,
    );
  }

  @Get('oauth/providers')
  @UseGuards(StoredProviderGuard)
  async getOAuthProviders(@Req() request: SessionRequest) {
    return this.authService.getOAuthProvidersByStakeKeyBech32(
      request.user.stakeKey,
    );
  }

  @Get('oauth/provider')
  @UseGuards(StoredProviderGuard)
  async getOAuthProvider(
    @Req() request: SessionRequest,
    @Query('provider') provider: OAuthProviderType,
  ) {
    return this.authService.getOAuthProviderBy(provider, request.user.stakeKey);
  }

  @Get('oauth/provider/check')
  @UseGuards(StoredProviderGuard)
  async getOAuthProviderCheck(
    @Req() request: SessionRequest,
    @Query('provider') provider: OAuthProviderType,
  ) {
    return this.authService.getOAuthProviderCheck(
      request.user.stakeKey,
      provider,
    );
  }

  @Post('oauth/add')
  @UseGuards(StoredProviderGuard)
  async addOAuthProvider(
    @Req() request: SessionRequest,
    @Body() payload: CreateOAuthDto,
  ) {
    const {
      provider,
      accessToken,
      refreshToken,
      expiresAt,
      metadata,
      providerUserId,
    } = payload;
    return this.authService.addOAuthProvider({
      provider,
      accessToken,
      refreshToken,
      expiresAt,
      metadata,
      providerUserId,
      stakeKeyBech32: request.user.stakeKey,
    });
  }

  @Post('oauth/refresh')
  @UseGuards(StoredProviderGuard)
  async initiateRefreshOAuth(
    @Req() request: SessionRequest,
    @Body('provider') provider: OAuthProviderType,
  ) {
    return this.authService.refreshOAuthProvider({
      provider,
      stakeKeyBech32: request.user.stakeKey,
    });
  }

  @Post('oauth/update')
  @UseGuards(StoredProviderGuard)
  async updateOAuthProvider(
    @Req() request: SessionRequest,
    @Body() payload: UpdateOAuthDto,
  ) {
    const { provider, accessToken, refreshToken, expiresAt, providerUserId } =
      payload;
    return this.authService.updateOAuthProvider({
      provider,
      accessToken,
      refreshToken,
      expiresAt,
      providerUserId,
      stakeKeyBech32: request.user.stakeKey,
    });
  }

  @Delete('oauth/delete')
  @UseGuards(StoredProviderGuard)
  async deleteOAuthProvider(
    @Req() request: SessionRequest,
    @Query('providerId', ParseIntPipe) providerId: number,
  ) {
    return this.authService.deleteOAuthProvider(
      request.user.stakeKey,
      providerId,
    );
  }
}
