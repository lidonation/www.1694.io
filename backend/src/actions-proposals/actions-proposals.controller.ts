import { govtoolDrepIdentity } from 'src/auth/govtool-identity';
import { GovtoolSessionService } from 'src/auth/govtool-session.service';
import type { GovtoolSession } from 'src/auth/govtool.contract';
import type { Request } from 'express';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Req,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/auth/guards/jwt.guard';
import { ActionsProposalsService } from './actions-proposals.service';
import { ZodValidationPipe } from 'src/common/validation';
import {
  actionsProposalIdParam,
  freshnessThresholdSchema,
  listActionsProposalsQuerySchema,
  proposalCommentSchema,
  proposalWriteIdSchema,
  proxiedRecordSchema,
} from './actions-proposals.schemas';
import type {
  ListActionsProposalsQuery,
  ProposalCommentInput,
  ProxiedRecordInput,
} from './actions-proposals.schemas';

function isOwnedDrep(drepId: unknown, ownedDrepId: string) {
  try {
    return (
      typeof drepId === 'string' && govtoolDrepIdentity(drepId) === ownedDrepId
    );
  } catch {
    return false;
  }
}

@Controller('actions-proposals')
export class ActionsProposalsController {
  constructor(
    private readonly actionsProposalsService: ActionsProposalsService,
    private readonly govtool: GovtoolSessionService,
  ) {}
  @Get('')
  findAll(
    @Query(new ZodValidationPipe(listActionsProposalsQuerySchema))
    {
      page,
      pageSize,
      s: search,
      sortBy,
      sortOrder,
      category,
      committee,
    }: ListActionsProposalsQuery,
  ) {
    return this.actionsProposalsService.findAll({
      page,
      pageSize,
      search,
      sortBy,
      sortOrder,
      category: category ? category.split(',') : [],
      committee: committee ? committee.split(',') : [],
    });
  }

  @Get('freshness')
  getFreshness(
    @Query('thresholdDays', new ZodValidationPipe(freshnessThresholdSchema))
    thresholdDays?: string,
  ) {
    const parsed = thresholdDays ? Number(thresholdDays) : 90;
    const days =
      Number.isFinite(parsed) && parsed > 0
        ? Math.max(1, Math.min(Math.floor(parsed), 3650))
        : 90;
    return this.actionsProposalsService.getDatasetFreshness(days);
  }

  @Get(':id')
  findOne(
    @Param('id', new ZodValidationPipe(actionsProposalIdParam)) id: string,
  ) {
    return this.actionsProposalsService.findOne(id);
  }

  @Get(':id/comments')
  findComments(
    @Param('id', new ZodValidationPipe(actionsProposalIdParam)) id: string,
  ) {
    return this.actionsProposalsService.findComments(id);
  }

  @Get(':id/polls')
  findPoll(
    @Param('id', new ZodValidationPipe(actionsProposalIdParam)) id: string,
  ) {
    return this.actionsProposalsService.findPoll(id);
  }

  @Post(':id/comments')
  @UseGuards(JwtAuthGuard)
  async createComment(
    @Param('id', new ZodValidationPipe(proposalWriteIdSchema)) id: string,
    @Body(new ZodValidationPipe(proposalCommentSchema))
    commentData: ProposalCommentInput,
    @Req() request: Request & { user: GovtoolSession },
  ) {
    if (commentData.data.bd_proposal_id !== id) {
      throw new BadRequestException('Comment must belong to this proposal');
    }
    return this.actionsProposalsService.createComment(
      commentData,
      await this.authorization(request.user, false),
    );
  }

  @Post('/poll/votes')
  @UseGuards(JwtAuthGuard)
  async createVote(
    @Body(new ZodValidationPipe(proxiedRecordSchema))
    voteData: ProxiedRecordInput,
    @Req() request: Request & { user: GovtoolSession },
  ) {
    return this.actionsProposalsService.createVote(
      voteData,
      await this.authorization(request.user, true, voteData.data.drep_id),
    );
  }
  private async authorization(
    session: GovtoolSession,
    poll: boolean,
    drepId?: unknown,
  ) {
    const context = await this.govtool.resolve(session);
    if (!context.govTool)
      throw new UnauthorizedException({
        code: 'govtool_sign_in_needed',
        message: 'Sign in to GovTool',
      });
    if (poll && !context.ownedDrepId)
      throw new ForbiddenException('An owned DRep is required');
    if (
      poll &&
      drepId !== undefined &&
      !isOwnedDrep(drepId, context.ownedDrepId)
    )
      throw new ForbiddenException('The vote must use the proven Owner DRep');
    return `Bearer ${context.govTool.accessToken}`;
  }
}
