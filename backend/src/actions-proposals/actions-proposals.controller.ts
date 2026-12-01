import type { Request } from 'express';
import type { Signature } from '../entities/signatures.entity';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt.guard';
import {
  budgetId,
  budgetVoteSchema,
  budgetChangeSchema,
  BudgetCommentPipe,
} from './budget-interaction.schemas';
import type {
  BudgetCommentInput,
  BudgetVoteInput,
  BudgetChangeInput,
} from './budget-interaction.schemas';
import {
  Body,
  Controller,
  Get,
  Header,
  UseGuards,
  Req,
  Put,
  Delete,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ActionsProposalsService } from './actions-proposals.service';
import { ZodValidationPipe } from 'src/common/validation';
import {
  actionsProposalIdParam,
  freshnessThresholdSchema,
  listActionsProposalsQuerySchema,
} from './actions-proposals.schemas';
import type { ListActionsProposalsQuery } from './actions-proposals.schemas';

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
    @Param('id', new ZodValidationPipe(budgetId)) id: string,
    @Body(new BudgetCommentPipe()) body: BudgetCommentInput,
    @Req() req: Request & { user: Signature },
  ) {
    return this.actionsProposalsService.createComment(id, body, req.user);
  }
  @Post(':id/poll/votes')
  @UseGuards(JwtAuthGuard)
  createVote(
    @Param('id', new ZodValidationPipe(budgetId)) id: string,
    @Body(new ZodValidationPipe(budgetVoteSchema)) body: BudgetVoteInput,
    @Req() req: Request & { user: Signature },
  ) {
    return this.actionsProposalsService.createVote(id, body, req.user);
  }
  @Put(':id/poll/votes')
  @UseGuards(JwtAuthGuard)
  changeVote(
    @Param('id', new ZodValidationPipe(budgetId)) id: string,
    @Body(new ZodValidationPipe(budgetChangeSchema)) body: BudgetChangeInput,
    @Req() req: Request & { user: Signature },
  ) {
    return this.actionsProposalsService.changeVote(id, body, req.user);
  }
  @Delete(':id/poll/votes')
  @UseGuards(JwtAuthGuard)
  withdrawVote(
    @Param('id', new ZodValidationPipe(budgetId)) id: string,
    @Req() req: Request & { user: Signature },
  ) {
    return this.actionsProposalsService.withdrawVote(id, req.user);
  }
  @Get(':id/eligibility')
  @UseGuards(OptionalJwtAuthGuard)
  @Header('Cache-Control', 'private, no-store')
  @Header('Vary', 'Cookie')
  eligibility(
    @Param('id', new ZodValidationPipe(budgetId)) id: string,
    @Req() req: Request & { user?: Signature },
  ) {
    return this.actionsProposalsService.eligibility(id, req.user);
  }
  @Get(':id/poll/tally')
  @Header('Cache-Control', 'public, max-age=0, must-revalidate')
  tally(@Param('id', new ZodValidationPipe(budgetId)) id: string) {
    return this.actionsProposalsService.tally(id);
  }
}
