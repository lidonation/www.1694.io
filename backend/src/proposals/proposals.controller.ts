import { Controller, Get, Param, Query } from '@nestjs/common';
import { ProposalsService } from './proposals.service';
import { ZodValidationPipe } from 'src/common/validation';
import { proposalIdParam, proposalQuerySchema } from './proposals.schemas';

@Controller('proposals')
export class ProposalsController {
  constructor(private readonly proposalsService: ProposalsService) {}

  @Get('')
  getProposalByQuery(
    @Query(new ZodValidationPipe(proposalQuerySchema))
    { query }: { query: string },
  ) {
    return this.proposalsService.getProposalByQuery(query);
  }

  @Get(':id')
  getProposalById(
    @Param('id', new ZodValidationPipe(proposalIdParam)) id: string,
  ) {
    return this.proposalsService.getProposalById(id);
  }
}
