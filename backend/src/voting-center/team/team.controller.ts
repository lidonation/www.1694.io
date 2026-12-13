import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { actionRef } from '../../action-surveys/action-surveys.contract';
import { JwtAuthGuard } from '../../auth/guards/jwt.guard';
import { boundSession, type SignedInRequest } from '../../auth/session-cookie';
import { ZodValidationPipe } from '../../common/validation';
import { TeamDraftStore } from './team-draft.store';
import type { DraftCommand } from './team-draft';
import {
  signerIdentity,
  teamCredential,
  teamDraftCommand,
  teamInvitation,
  teamInvitationId,
  teamProof,
  type SignerIdentity,
  type TeamInvitation,
  type TeamProof,
} from './team-membership.contract';
import { TeamMembershipService } from './team-membership.service';

@Controller('voting-center/teams/:credential')
@UseGuards(JwtAuthGuard)
export class VotingCenterTeamController {
  constructor(
    private readonly members: TeamMembershipService,
    private readonly drafts: TeamDraftStore,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read(
    @Req() req: SignedInRequest,
    @Param('credential', new ZodValidationPipe(teamCredential))
    credential: string,
  ) {
    return this.members.read(credential, boundSession(req));
  }

  @Post('signer/challenge')
  @Header('Cache-Control', 'no-store')
  challenge(
    @Req() req: SignedInRequest,
    @Param('credential', new ZodValidationPipe(teamCredential))
    credential: string,
    @Body(new ZodValidationPipe(signerIdentity)) input: SignerIdentity,
  ) {
    return this.members.challenge(credential, boundSession(req), input);
  }

  @Post('signer/join')
  @Header('Cache-Control', 'no-store')
  join(
    @Req() req: SignedInRequest,
    @Param('credential', new ZodValidationPipe(teamCredential))
    credential: string,
    @Body(new ZodValidationPipe(teamProof)) input: TeamProof,
  ) {
    return this.members.join(credential, boundSession(req), input);
  }

  @Post('invitations')
  @Header('Cache-Control', 'no-store')
  invite(
    @Req() req: SignedInRequest,
    @Param('credential', new ZodValidationPipe(teamCredential))
    credential: string,
    @Body(new ZodValidationPipe(teamInvitation)) input: TeamInvitation,
  ) {
    return this.members.invite(credential, boundSession(req), input);
  }

  @Post('invitations/:id/accept')
  @Header('Cache-Control', 'no-store')
  accept(
    @Req() req: SignedInRequest,
    @Param('credential', new ZodValidationPipe(teamCredential))
    credential: string,
    @Param('id', new ZodValidationPipe(teamInvitationId)) id: string,
  ) {
    return this.members.accept(credential, boundSession(req), id);
  }

  @Get('drafts/:action')
  @Header('Cache-Control', 'no-store')
  async draft(
    @Req() req: SignedInRequest,
    @Param('credential', new ZodValidationPipe(teamCredential))
    credential: string,
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
  ) {
    const { team, subject } = await this.members.context(
      credential,
      boundSession(req),
      false,
    );
    return { draft: await this.drafts.read(team, action, subject) };
  }

  @Post('drafts/:action')
  @Header('Cache-Control', 'no-store')
  async change(
    @Req() req: SignedInRequest,
    @Param('credential', new ZodValidationPipe(teamCredential))
    credential: string,
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Body(new ZodValidationPipe(teamDraftCommand)) command: DraftCommand,
  ) {
    const { team, subject, refresh } = await this.members.context(
      credential,
      boundSession(req),
      true,
    );
    const result = await this.drafts.change(
      team,
      action,
      subject,
      command,
      refresh,
    );
    if (result.ok === true) return result;
    if (result.reason === 'forbidden') throw new ForbiddenException(result);
    if (result.reason === 'invalid-comment')
      throw new BadRequestException(result);
    throw new ConflictException(result);
  }
}
