import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ZodValidationPipe } from 'src/common/validation';
import { CardanoSignerService } from './cardano-signer.service';
import { AuthService } from './auth.service';
import { ClaimService } from '../drep/claim.service';
import { GovtoolSessionService } from './govtool-session.service';
import {
  GOVERNANCE_COOKIE,
  governanceIdentitySchema,
  governanceLoginSchema,
  governanceRoleCookie,
  governanceRoleSchema,
} from './governance-session.contract';
import type {
  GovernanceLogin,
  GovernanceRole,
  GovernanceSignIn,
} from './governance-session.contract';
import { GovernanceSessionService } from './governance-session.service';
import {
  sendsCookie,
  SESSION_COOKIE,
  sessionCookieOptions,
} from './session-cookie';

@Controller('auth/governance')
export class GovernanceSessionController {
  constructor(
    private readonly signer: CardanoSignerService,
    private readonly sessions: GovernanceSessionService,
    private readonly claims: ClaimService,
    private readonly auth: AuthService,
    private readonly govtool: GovtoolSessionService,
  ) {}

  @Post('challenge')
  @Header('Cache-Control', 'no-store')
  challenge(
    @Body(new ZodValidationPipe(governanceIdentitySchema))
    input: GovernanceSignIn,
  ) {
    return this.signer.createGovernanceChallenge(input);
  }

  @Post('login')
  @Header('Cache-Control', 'no-store')
  async login(
    @Body(new ZodValidationPipe(governanceLoginSchema)) input: GovernanceLogin,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { token, lifetime, session } = await this.sessions.login(input);
    if (
      session.role === 'drep' ||
      session.role === 'stakeholder' ||
      session.role === 'delegator'
    ) {
      const link = await this.claims.linkedAccount({
        role: session.role === 'drep' ? 'drep' : 'stakeholder',
        credential: session.credential,
      });
      if (link) {
        const siteToken = await this.auth.linkedRoleToken(link, lifetime);
        await this.govtool.revokeRequest(request);
        await this.sessions.issueLinkedRoles(
          link,
          session.role === 'drep' ? 'drep' : 'stakeholder',
          lifetime,
          response,
        );
        response.cookie(SESSION_COOKIE, siteToken, {
          ...sessionCookieOptions,
          maxAge: lifetime * 1000,
        });
        return {
          ...session,
          role: session.role === 'delegator' ? 'stakeholder' : session.role,
          linkedAccount: true,
        };
      }
    }
    response.cookie(GOVERNANCE_COOKIE, token, {
      ...sessionCookieOptions,
      maxAge: lifetime * 1000,
    });
    response.cookie(governanceRoleCookie(session.role), token, {
      ...sessionCookieOptions,
      maxAge: lifetime * 1000,
    });
    return session;
  }

  @Get('session')
  @Header('Cache-Control', 'no-store')
  session(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!sendsCookie(request, GOVERNANCE_COOKIE)) {
      response.status(HttpStatus.NO_CONTENT);
      return;
    }
    return this.sessions.current(request);
  }

  @Get('roles')
  @Header('Cache-Control', 'no-store')
  roles(@Req() request: Request) {
    return this.sessions.roles(request);
  }

  @Post('roles/switch')
  @Header('Cache-Control', 'no-store')
  async switchRole(
    @Req() request: Request,
    @Body('role', new ZodValidationPipe(governanceRoleSchema))
    role: GovernanceRole,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { token, session, maxAge } = await this.sessions.switchRole(
      request,
      role,
    );
    response.cookie(GOVERNANCE_COOKIE, token, {
      ...sessionCookieOptions,
      maxAge,
    });
    return session;
  }

  @Delete('session')
  @Header('Cache-Control', 'no-store')
  logout(@Res({ passthrough: true }) response: Response) {
    response.clearCookie(GOVERNANCE_COOKIE, sessionCookieOptions);
    for (const role of governanceRoleSchema.options)
      response.clearCookie(governanceRoleCookie(role), sessionCookieOptions);
    return { success: true };
  }
}
