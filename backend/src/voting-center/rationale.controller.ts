import {
  BadGatewayException,
  Body,
  Controller,
  ForbiddenException,
  Header,
  NotFoundException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { actionRef } from '../action-surveys/action-surveys.contract';
import { GovernanceSessionService } from '../auth/governance-session.service';
import { ZodValidationPipe } from '../common/validation';
import { IpfsService } from '../ipfs/ipfs.service';
import { DrepQueueService } from './drep-queue.service';
import { RoleVoteService } from './role-votes/role-vote.service';
import {
  rationalePublication,
  type RationalePublication,
} from './rationale.contract';

@Controller('voting-center/actions')
export class RationaleController {
  constructor(
    private readonly sessions: GovernanceSessionService,
    private readonly queue: DrepQueueService,
    private readonly ipfs: IpfsService,
    private readonly roleVotes: RoleVoteService,
  ) {}

  @Post(':action/rationale')
  @Header('Cache-Control', 'no-store')
  async publish(
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Body(new ZodValidationPipe(rationalePublication))
    input: RationalePublication,
    @Req() request: Request,
  ) {
    const role = input.role ?? 'drep';
    const { credential } = await this.sessions.require(request, role);
    if (credential !== input.credential)
      throw new ForbiddenException('Voting Center account changed');
    if (role === 'committee') {
      const { eligible } = await this.roleVotes.eligibility(request, action);
      if (!eligible)
        throw new NotFoundException('Action is not open for this role');
    } else {
      await this.queue.review(credential, action);
    }
    const { ipfs_hash: cid } = await this.ipfs.uploadAttachmentToIPFS(
      Buffer.from(input.metadataText, 'utf8'),
    );
    if (!/^(?:b[a-z2-7]{20,110}|Qm[1-9A-HJ-NP-Za-km-z]{44})$/.test(cid))
      throw new BadGatewayException('Invalid IPFS address');
    return { url: `ipfs://${cid}` };
  }
}
