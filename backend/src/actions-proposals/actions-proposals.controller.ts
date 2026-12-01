import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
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

@Controller('actions-proposals')
export class ActionsProposalsController {
  constructor(
    private readonly actionsProposalsService: ActionsProposalsService,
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
  createComment(
    @Param('id', new ZodValidationPipe(proposalWriteIdSchema)) id: string,
    @Body(new ZodValidationPipe(proposalCommentSchema))
    commentData: ProposalCommentInput,
    @Headers('authorization') authorization: string,
  ) {
    if (commentData.data.bd_proposal_id !== id) {
      throw new BadRequestException('Comment must belong to this proposal');
    }
    return this.actionsProposalsService.createComment(
      commentData,
      authorization,
    );
  }

  @Post('/poll/votes')
  @UseGuards(JwtAuthGuard)
  createVote(
    @Body(new ZodValidationPipe(proxiedRecordSchema))
    voteData: ProxiedRecordInput,
    @Headers('authorization') authorization: string,
  ) {
    return this.actionsProposalsService.createVote(voteData, authorization);
  }
}
