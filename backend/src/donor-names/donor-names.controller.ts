import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { createHash } from 'node:crypto';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { sessionCookieExtractor } from '../auth/session-cookie';
import { ZodValidationPipe } from '../common/validation';
import {
  donationReferenceSchema,
  donorChallengeSchema,
  donorProofSchema,
  type DonorChallengeInput,
  type DonorProofInput,
  type DonorSession,
} from './donor-names.contract';
import { DonorNamesService } from './donor-names.service';

type SessionRequest = Request & { user: { stakeKey: string } };
const actor = (req: SessionRequest): DonorSession => ({
  stakeKey: req.user.stakeKey,
  sessionId: createHash('sha256')
    .update(sessionCookieExtractor(req) ?? '')
    .digest('hex'),
});

@Controller('donor-names')
@UseGuards(JwtAuthGuard)
export class DonorNamesController {
  constructor(private readonly donors: DonorNamesService) {}

  @Get('mine')
  mine(@Req() req: SessionRequest) {
    return this.donors.mine(actor(req));
  }

  @Get('names')
  names(@Req() req: SessionRequest) {
    return this.donors.names(actor(req));
  }

  @Post('challenge')
  challenge(
    @Req() req: SessionRequest,
    @Body(new ZodValidationPipe(donorChallengeSchema))
    input: DonorChallengeInput,
  ) {
    return this.donors.challenge(actor(req), input);
  }

  @Post()
  name(
    @Req() req: SessionRequest,
    @Body(new ZodValidationPipe(donorProofSchema)) input: DonorProofInput,
  ) {
    return this.donors.name(actor(req), input);
  }

  @Delete(':reference')
  @HttpCode(204)
  remove(
    @Req() req: SessionRequest,
    @Param('reference', new ZodValidationPipe(donationReferenceSchema))
    reference: string,
  ) {
    return this.donors.remove(actor(req), reference);
  }
}
