import {
  Body,
  Controller,
  Delete,
  Get,
  ForbiddenException,
  Header,
  Param,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import {
  ballotAction,
  ballotChoice,
  rationaleAttachment,
  rationaleDraftRequest,
  type BallotChoice,
  type RationaleAttachment,
  type RationaleDraftRequest,
} from './ballot.contract';
import { BallotService } from './ballot.service';

@Controller('voting-center/ballot')
export class BallotController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly ballots: BallotService,
  ) {}

  private async identity(request: Request) {
    const identity = await this.sessions.require(request);
    const role = request.query?.role ?? 'drep';
    if (
      !['drep', 'spo', 'committee'].includes(identity.role) ||
      role !== identity.role ||
      request.query?.credential !== identity.credential
    )
      throw new ForbiddenException('Governance identity changed');
    return identity;
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  async read(@Req() request: Request) {
    return this.ballots.read(await this.identity(request));
  }

  @Put(':action')
  @Header('Cache-Control', 'no-store')
  async save(
    @Param('action', new ZodValidationPipe(ballotAction)) action: string,
    @Body(new ZodValidationPipe(ballotChoice)) value: BallotChoice,
    @Req() request: Request,
  ) {
    const identity = await this.identity(request);
    await this.ballots.save(identity, action, value);
    return this.ballots.read(identity);
  }
  @Put(':action/rationale-draft')
  @Header('Cache-Control', 'no-store')
  async saveRationaleDraft(
    @Param('action', new ZodValidationPipe(ballotAction)) action: string,
    @Body(new ZodValidationPipe(rationaleDraftRequest))
    { text, checklist }: RationaleDraftRequest,
    @Req() request: Request,
  ) {
    const identity = await this.identity(request);
    await this.ballots.saveRationaleDraft(identity, action, text, checklist);
    return this.ballots.read(identity);
  }

  @Put(':action/rationale')
  @Header('Cache-Control', 'no-store')
  async attachRationale(
    @Param('action', new ZodValidationPipe(ballotAction)) action: string,
    @Body(new ZodValidationPipe(rationaleAttachment))
    { text, rationale }: RationaleAttachment,
    @Req() request: Request,
  ) {
    const identity = await this.identity(request);
    if (identity.role !== 'committee')
      throw new ForbiddenException('Committee ballot required');
    await this.ballots.attachRationale(identity, action, text, rationale);
    return this.ballots.read(identity);
  }

  @Post(':action/remove')
  @Header('Cache-Control', 'no-store')
  async remove(
    @Param('action', new ZodValidationPipe(ballotAction)) action: string,
    @Body(new ZodValidationPipe(ballotChoice)) value: BallotChoice,
    @Req() request: Request,
  ) {
    const identity = await this.identity(request);
    await this.ballots.removeMatching(identity, action, value);
    return this.ballots.read(identity);
  }

  @Delete(':action')
  @Header('Cache-Control', 'no-store')
  async deleteDraft(
    @Param('action', new ZodValidationPipe(ballotAction)) action: string,
    @Body(new ZodValidationPipe(ballotChoice)) value: BallotChoice,
    @Req() request: Request,
  ) {
    const identity = await this.identity(request);
    await this.ballots.removeMatching(identity, action, value, true);
    return this.ballots.read(identity);
  }
}
