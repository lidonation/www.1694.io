import {
  Body,
  Controller,
  ForbiddenException,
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
import { ActionSurveysService } from '../../action-surveys/action-surveys.service';
import { JwtAuthGuard } from '../../auth/guards/jwt.guard';
import { boundSession, type SignedInRequest } from '../../auth/session-cookie';
import { ZodValidationPipe } from '../../common/validation';
import { VotingCenterFeesService } from '../../voting-center-fees/voting-center-fees.service';
import { DrepQueueService } from '../drep-queue.service';
import {
  NativeTeamSigningStore,
  witnessHex,
} from './native-team-signing.store';
import { teamCredential } from './team-membership.contract';
import { TeamMembershipService } from './team-membership.service';

const witnessUpload = z.strictObject({
  witness: z.string().regex(witnessHex),
});

@Controller('voting-center/teams/:credential/drafts/:action/signing/:txId')
@UseGuards(JwtAuthGuard)
export class NativeTeamSigningController {
  constructor(
    private readonly members: TeamMembershipService,
    private readonly store: NativeTeamSigningStore,
    private readonly fees: VotingCenterFeesService,
    private readonly queue: DrepQueueService,
    private readonly surveys: ActionSurveysService,
  ) {}

  private async context(
    req: SignedInRequest,
    credential: string,
    action: string,
    write: boolean,
  ) {
    const { team, subject, drep } = await this.members.context(
      credential,
      boundSession(req),
      write,
    );
    if (drep.kind !== 'native')
      throw new ForbiddenException('A native script DRep team is required');
    // Uploads need a fresh tip and an open action; status polls share the cached tip.
    if (!write)
      return {
        team,
        subject,
        action,
        tipSlot: await this.surveys.currentSlot(),
      };
    await this.queue.assertOpen(action);
    const { slot } = await this.fees.currentTip();
    return { team, subject, action, tipSlot: slot };
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  async status(
    @Req() req: SignedInRequest,
    @Param('credential', new ZodValidationPipe(teamCredential))
    credential: string,
    @Param('action', new ZodValidationPipe(actionRef)) action: string,
    @Param('txId', new ZodValidationPipe(txHash)) txId: string,
  ) {
    return this.store.status(
      await this.context(req, credential, action, false),
      txId,
    );
  }

  @Post('witnesses')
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
    return this.store.addWitness(
      await this.context(req, credential, action, true),
      txId,
      input.witness,
    );
  }
}
