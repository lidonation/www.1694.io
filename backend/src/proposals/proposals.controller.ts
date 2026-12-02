import { ProposalVotesService } from './proposal-votes.service';
import {
  proposalVotesQuerySchema,
  type ProposalVotesQuery,
} from './proposal-votes.schemas';
import { Controller, Get, Param, Query } from '@nestjs/common';
import { ProposalsService } from './proposals.service';
import { ZodValidationPipe } from 'src/common/validation';
import { proposalIdParam, proposalQuerySchema } from './proposals.schemas';

@Controller('proposals')
export class ProposalsController {
  constructor(
    private readonly proposalsService: ProposalsService,
    private readonly votesService: ProposalVotesService,
  ) {}

  @Get('')
  getProposalByQuery(
    @Query(new ZodValidationPipe(proposalQuerySchema))
    { query }: { query: string },
  ) {
    return this.proposalsService.getProposalByQuery(query);
  }

  @Get(':id/votes')
  getVotes(
    @Param('id', new ZodValidationPipe(proposalIdParam)) id: string,
    @Query(new ZodValidationPipe(proposalVotesQuerySchema))
    query: ProposalVotesQuery,
  ) {
    return this.votesService.list(id, query);
  }

  @Get(':id')
  getProposalById(
    @Param('id', new ZodValidationPipe(proposalIdParam)) id: string,
  ) {
    return this.proposalsService.getProposalById(id);
  }
}
