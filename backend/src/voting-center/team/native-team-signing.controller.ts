import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import {
  actionRef,
  txHash,
} from '../../action-surveys/action-surveys.contract';
import { JwtAuthGuard } from '../../auth/guards/jwt.guard';
import { boundSession, type SignedInRequest } from '../../auth/session-cookie';
import { ZodValidationPipe } from '../../common/validation';
import { TeamVoteService } from './team-vote.service';
import { teamVoteBuild, type TeamVoteBuild } from './team-vote.contract';
import { teamCredential } from './team-membership.contract';

import { witnessHex } from './native-team-signing.store';
const witnessUpload = z.strictObject({
  witness: z.string().regex(witnessHex),
});

@Controller('voting-center/teams/:credential/drafts/:action/signing')
@UseGuards(JwtAuthGuard)
export class NativeTeamSigningController {
  constructor(private readonly service: TeamVoteService) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  build(
    @Req() req: SignedInRequest,
    @Param('credential', new ZodValidationPipe(teamCredential))
    credential: string,
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Body(new ZodValidationPipe(teamVoteBuild)) input: TeamVoteBuild,
  ) {
    return this.service.build(credential, boundSession(req), action, input);
  }

  @Post(':txId/submit')
  @Header('Cache-Control', 'no-store')
  submit(
    @Req() req: SignedInRequest,
    @Param('credential', new ZodValidationPipe(teamCredential))
    credential: string,
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Param('txId', new ZodValidationPipe(txHash)) txId: string,
  ) {
    return this.service.submit(credential, boundSession(req), action, txId);
  }

  @Get(':txId')
  @Header('Cache-Control', 'no-store')
  async status(
    @Req() req: SignedInRequest,
    @Param('credential', new ZodValidationPipe(teamCredential))
    credential: string,
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Param('txId', new ZodValidationPipe(txHash)) txId: string,
  ) {
    return this.service.status(credential, boundSession(req), action, txId);
  }

  @Post(':txId/witnesses')
  @Header('Cache-Control', 'no-store')
  async addWitness(
    @Req() req: SignedInRequest,
    @Param('credential', new ZodValidationPipe(teamCredential))
    credential: string,
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Param('txId', new ZodValidationPipe(txHash)) txId: string,
    @Body(new ZodValidationPipe(witnessUpload))
    input: z.infer<typeof witnessUpload>,
  ) {
    return this.service.addWitness(
      credential,
      boundSession(req),
      action,
      txId,
      input.witness,
    );
  }
}
