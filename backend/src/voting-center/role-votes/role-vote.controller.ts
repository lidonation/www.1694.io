import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { actionRef } from '../../action-surveys/action-surveys.contract';
import { ZodValidationPipe } from '../../common/validation';
import { feeSubmissionSchema } from '../../voting-center-fees/fees.contract';
import {
  drepUpdateBuildRequest,
  roleVoteBuildRequest,
  roleVotePlanRequest,
  roleVoteSignatureRequest,
  type DrepUpdateBuildRequest,
  type RoleVoteBuildRequest,
  type RoleVotePlanRequest,
  type RoleVoteSignature,
} from './role-vote.contract';
import { RoleVoteService } from './role-vote.service';

const txHash = new ZodValidationPipe(feeSubmissionSchema.shape.txHash);

@Controller('voting-center/role-votes')
export class RoleVoteController {
  constructor(private readonly votes: RoleVoteService) {}

  @Get('queue')
  @Header('Cache-Control', 'no-store')
  queue(@Req() request: Request) {
    return this.votes.queue(request);
  }

  @Get('queue/read')
  @Header('Cache-Control', 'no-store')
  readQueue(@Req() request: Request) {
    return this.votes.queue(request, true);
  }

  @Get('actions/:action/eligibility')
  @Header('Cache-Control', 'no-store')
  eligibility(
    @Req() request: Request,
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
  ) {
    return this.votes.eligibility(request, action);
  }

  @Get('sponsorship')
  @Header('Cache-Control', 'no-store')
  sponsorship(@Req() request: Request) {
    return this.votes.sponsorship(request);
  }

  @Post('plan')
  @Header('Cache-Control', 'no-store')
  plan(
    @Body(new ZodValidationPipe(roleVotePlanRequest))
    input: RoleVotePlanRequest,
    @Req() request: Request,
  ) {
    return this.votes.plan(request, input);
  }

  @Post('build')
  @Header('Cache-Control', 'no-store')
  build(
    @Body(new ZodValidationPipe(roleVoteBuildRequest))
    input: RoleVoteBuildRequest,
    @Req() request: Request,
  ) {
    return this.votes.build(request, input);
  }

  @Post('drep-update')
  @Header('Cache-Control', 'no-store')
  drepUpdate(
    @Body(new ZodValidationPipe(drepUpdateBuildRequest))
    input: DrepUpdateBuildRequest,
    @Req() request: Request,
  ) {
    return this.votes.drepUpdate(request, input);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Req() request: Request) {
    return this.votes.list(request);
  }

  @Get('batches')
  @Header('Cache-Control', 'no-store')
  resumableBatches(@Req() request: Request) {
    return this.votes.resumableBatches(request);
  }

  @Get('batches/:id')
  @Header('Cache-Control', 'no-store')
  batch(@Req() request: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.votes.batch(request, id);
  }

  @Post('batches/:id/send')
  @Header('Cache-Control', 'no-store')
  sendBatch(@Req() request: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.votes.sendBatch(request, id);
  }

  @Get(':txHash')
  @Header('Cache-Control', 'no-store')
  read(@Param('txHash', txHash) hash: string, @Req() request: Request) {
    return this.votes.read(request, hash);
  }

  /** The unsigned transaction in the text envelope `cardano-cli` reads. */
  @Get(':txHash/file')
  @Header('Cache-Control', 'no-store')
  async file(
    @Param('txHash', txHash) hash: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { file } = await this.votes.read(request, hash);
    response.attachment(file.name);
    return file.envelope;
  }

  @Post(':txHash/signature')
  @Header('Cache-Control', 'no-store')
  sign(
    @Param('txHash', txHash) hash: string,
    @Body(new ZodValidationPipe(roleVoteSignatureRequest))
    input: RoleVoteSignature,
    @Req() request: Request,
  ) {
    return this.votes.sign(request, hash, input);
  }
}
