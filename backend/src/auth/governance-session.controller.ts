import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ZodValidationPipe } from 'src/common/validation';
import { CardanoSignerService } from './cardano-signer.service';
import {
  GOVERNANCE_COOKIE,
  governanceIdentitySchema,
  governanceLoginSchema,
} from './governance-session.contract';
import type {
  GovernanceIdentity,
  GovernanceLogin,
} from './governance-session.contract';
import { GovernanceSessionService } from './governance-session.service';
import { sessionCookieOptions } from './session-cookie';

@Controller('auth/governance')
export class GovernanceSessionController {
  constructor(
    private readonly signer: CardanoSignerService,
    private readonly sessions: GovernanceSessionService,
  ) {}

  @Post('challenge')
  @Header('Cache-Control', 'no-store')
  challenge(
    @Body(new ZodValidationPipe(governanceIdentitySchema))
    input: GovernanceIdentity,
  ) {
    return this.signer.createGovernanceChallenge(input);
  }

  @Post('login')
  @Header('Cache-Control', 'no-store')
  async login(
    @Body(new ZodValidationPipe(governanceLoginSchema)) input: GovernanceLogin,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { token, lifetime, session } = await this.sessions.login(input);
    response.cookie(GOVERNANCE_COOKIE, token, {
      ...sessionCookieOptions,
      maxAge: lifetime * 1000,
    });
    return session;
  }

  @Get('session')
  @Header('Cache-Control', 'no-store')
  session(@Req() request: Request) {
    return this.sessions.require(request);
  }

  @Delete('session')
  @Header('Cache-Control', 'no-store')
  logout(@Res({ passthrough: true }) response: Response) {
    response.clearCookie(GOVERNANCE_COOKIE, sessionCookieOptions);
    return { success: true };
  }
}
