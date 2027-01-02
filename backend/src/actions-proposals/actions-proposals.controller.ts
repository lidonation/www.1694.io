import { z } from 'zod';
import { syncedProposalId } from './synced-proposal.contract';
import { FileInterceptor } from '@nestjs/platform-express';
import { UploadSizeFilter } from '../attachment/upload-validation';
import { UPLOAD_MAX_BYTES } from '../attachment/upload-contract';
import type { Response, Request } from 'express';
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
  UseFilters,
  UseInterceptors,
  UploadedFile,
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
  Res,
} from '@nestjs/common';
import { ActionsProposalsService } from './actions-proposals.service';
import { ZodValidationPipe } from 'src/common/validation';
import {
  actionsProposalIdParam,
  freshnessQuerySchema,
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
    query: ListActionsProposalsQuery,
  ) {
    return this.actionsProposalsService.findAll(query);
  }

  @Get('freshness')
  getFreshness(
    @Query(new ZodValidationPipe(freshnessQuerySchema))
    query: ListActionsProposalsQuery,
  ) {
    return this.actionsProposalsService.getDatasetFreshness(query);
  }

  @Get('download')
  async download(
    @Query(new ZodValidationPipe(listActionsProposalsQuerySchema))
    query: ListActionsProposalsQuery,
    @Res() response: Response,
  ) {
    const file = await this.actionsProposalsService.download(query);
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${file.filename}"`,
    );
    response.setHeader('Cache-Control', 'no-store');
    response.send(file.csv);
  }

  @Get('records/:id')
  @Header('Cache-Control', 'public, max-age=60')
  findSourceRecord(
    @Param('id', new ZodValidationPipe(actionsProposalIdParam)) id: string,
  ) {
    return this.actionsProposalsService.findSourceRecord(id);
  }

  @Get(':id')
  @Header('Cache-Control', 'public, max-age=60')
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

  @Post(':id/comments/images')
  @UseGuards(JwtAuthGuard)
  @UseFilters(UploadSizeFilter)
  @UseInterceptors(
    FileInterceptor('attachment', {
      limits: { fileSize: UPLOAD_MAX_BYTES, files: 1, fields: 0 },
    }),
  )
  uploadCommentImage(
    @Param('id', new ZodValidationPipe(budgetId)) id: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: Request & { user: Signature },
  ) {
    return this.actionsProposalsService.uploadCommentImage(id, file, req.user);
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
  tally(
    @Param(
      'id',
      new ZodValidationPipe(
        z.union([budgetId, z.string().regex(syncedProposalId)]),
      ),
    )
    id: string,
  ) {
    return this.actionsProposalsService.tally(id);
  }
}
