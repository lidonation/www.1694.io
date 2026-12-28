import {
  GOVERNANCE_COOKIE,
  governanceRoleCookie,
  governanceRoleSchema,
} from './governance-session.contract';
import { GovernanceSessionService } from './governance-session.service';
import { GovtoolSessionService } from './govtool-session.service';
import type { GovtoolSession } from './govtool.contract';
import {
  Body,
  Controller,
  Delete,
  GoneException,
  HttpStatus,
  Header,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from './guards/jwt.guard';
import { SessionReadGuard } from './guards/session-read.guard';
import {
  SESSION_COOKIE,
  sessionCookieOptions,
  type SessionInfo,
} from './session-cookie';
import { CardanoSignerService } from './cardano-signer.service';
import { AuthService } from './auth.service';
import {
  cardanoSignerChallengeSchema,
  loginFileSignaturesSchema,
  unifiedLoginSchema,
  verifyDRepSignatureSchema,
} from './auth.dto';
import type {
  CardanoSignerChallengeInput,
  LoginFileSignaturesInput,
  UnifiedLoginDto,
  VerifyDRepSignatureDto,
} from './auth.dto';
import { ClaimService } from '../drep/claim.service';
import {
  verifyClaimProofSchema,
  type VerifyClaimProofInput,
} from '../drep/claim.contract';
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
    private govtool: GovtoolSessionService,
    private governance: GovernanceSessionService,
  ) {}

  @Post('cardano-signer/challenge')
  async cardanoSignerChallenge(
    @Body(new ZodValidationPipe(cardanoSignerChallengeSchema))
    input: CardanoSignerChallengeInput,
  ) {
    return this.cardanoSigner.createChallenge(input);
  }

  @Post('browser-wallet/challenge')
  @Header('Cache-Control', 'no-store')
  browserWalletChallenge(
    @Body(new ZodValidationPipe(cardanoSignerChallengeSchema))
    input: CardanoSignerChallengeInput,
  ) {
    return this.cardanoSigner.createChallenge(input, 'browser_wallet');
  }

  @Post('login')
  async login(
    @Req() request: Request,
    @Body(new ZodValidationPipe(unifiedLoginSchema)) payload: UnifiedLoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { access_token, ...body } =
      await this.authService.unifiedLogin(payload);
    await this.govtool.revokeRequest(request);
    const link = await this.claimService.linkedAccount({
      role: 'stakeholder',
      credential: body.session.stakeKey,
    });
    const maxAge = Math.max(0, Date.parse(body.session.expiresAt) - Date.now());
    if (link && maxAge > 0)
      await this.governance.issueLinkedRoles(
        link,
        'stakeholder',
        Math.ceil(maxAge / 1000),
        response,
      );
    else await this.governance.clearLinkedRoles(request, response);
    response.setHeader('Cache-Control', 'no-store');
    response.cookie(SESSION_COOKIE, access_token, {
      ...sessionCookieOptions,
      maxAge,
    });
    return { ...body, ...(link ? { linkedDrepId: link.drepId } : {}) };
  }

  @Post('logout')
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    try {
      await this.govtool.revokeRequest(request);
    } finally {
      response.setHeader('Cache-Control', 'no-store');
      response.clearCookie(SESSION_COOKIE, sessionCookieOptions);
      response.clearCookie(GOVERNANCE_COOKIE, sessionCookieOptions);
      for (const role of governanceRoleSchema.options)
        response.clearCookie(governanceRoleCookie(role), sessionCookieOptions);
    }
    return { success: true };
  }

  @Get('session')
  @UseGuards(SessionReadGuard)
  async session(
    @Req() request: Request & { user?: SessionInfo },
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader('Cache-Control', 'no-store');
    if (!request.user) {
      response.status(HttpStatus.NO_CONTENT);
      return;
    }
    const { stakeKey, loginMethod, expiresAt } = request.user;
    const link = await this.claimService.linkedAccount({
      role: 'stakeholder',
      credential: stakeKey,
    });
    return {
      stakeKey,
      loginMethod,
      expiresAt,
      ...(link ? { linkedDrepId: link.drepId } : {}),
    };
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
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  async getOAuthProviders(@Req() req: Request & { user: GovtoolSession }) {
    const status = await this.govtool.status(req.user);
    return status.authenticated ? [{ provider: 'govtools', ...status }] : [];
  }
  @Get('oauth/provider')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  getOAuthProvider(@Req() req: Request & { user: GovtoolSession }) {
    return this.govtool.status(req.user);
  }
  @Get('oauth/provider/check')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  async getOAuthProviderCheck(@Req() req: Request & { user: GovtoolSession }) {
    return { hasProvider: (await this.govtool.status(req.user)).authenticated };
  }
  @Post('oauth/add')
  @UseGuards(JwtAuthGuard)
  addOAuthProvider() {
    throw new GoneException('Use the server GovTool sign-in');
  }
  @Post('oauth/update')
  @UseGuards(JwtAuthGuard)
  updateOAuthProvider() {
    throw new GoneException('Use the server GovTool sign-in');
  }
  @Post('oauth/refresh')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  initiateRefreshOAuth(@Req() req: Request & { user: GovtoolSession }) {
    return this.govtool.status(req.user, true);
  }
  @Delete('oauth/delete')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  deleteOAuthProvider(@Req() req: Request & { user: GovtoolSession }) {
    return this.govtool.discard(req.user);
  }
}
