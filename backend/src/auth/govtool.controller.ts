import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ZodValidationPipe } from 'src/common/validation';
import { JwtAuthGuard } from './guards/jwt.guard';
import { GovtoolSessionService } from './govtool-session.service';
import {
  govtoolChallengeSchema,
  govtoolConsentSchema,
  govtoolLoginSchema,
  govtoolUsernameSchema,
} from './govtool.contract';
import type { GovtoolLogin, GovtoolSession } from './govtool.contract';
type SessionRequest = Request & { user: GovtoolSession };

@Controller('auth/govtool')
@UseGuards(JwtAuthGuard)
export class GovtoolController {
  constructor(private readonly sessions: GovtoolSessionService) {}
  @Post('challenge')
  @Header('Cache-Control', 'no-store')
  challenge(
    @Req() req: SessionRequest,
    @Body(new ZodValidationPipe(govtoolChallengeSchema))
    body: { identifier: string },
  ) {
    return this.sessions.challenge(req.user, body.identifier);
  }
  @Post('login')
  @Header('Cache-Control', 'no-store')
  login(
    @Req() req: SessionRequest,
    @Body(new ZodValidationPipe(govtoolLoginSchema)) body: GovtoolLogin,
  ) {
    return this.sessions.login(req.user, body);
  }
  @Get('status')
  @Header('Cache-Control', 'no-store')
  status(@Req() req: SessionRequest) {
    return this.sessions.status(req.user);
  }
  @Post('refresh')
  @Header('Cache-Control', 'no-store')
  refresh(@Req() req: SessionRequest) {
    return this.sessions.status(req.user, true);
  }
  @Post('consent')
  @Header('Cache-Control', 'no-store')
  consent(
    @Req() req: SessionRequest,
    @Body(new ZodValidationPipe(govtoolConsentSchema))
    body: { staySignedIn: boolean },
  ) {
    return this.sessions.consent(req.user, body.staySignedIn);
  }
  @Put('username')
  @Header('Cache-Control', 'no-store')
  username(
    @Req() req: SessionRequest,
    @Body(new ZodValidationPipe(govtoolUsernameSchema))
    body: { govtoolUsername: string },
  ) {
    return this.sessions.username(req.user, body.govtoolUsername);
  }
  @Delete()
  @Header('Cache-Control', 'no-store')
  discard(@Req() req: SessionRequest) {
    return this.sessions.discard(req.user);
  }
}
