import { Controller, Get, Param } from '@nestjs/common';
import { ZodValidationPipe } from '../common/validation';
import { voterIdParam } from '../drep/drep.schemas';
import { EkklesiaResultsReader } from './ekklesia-results.reader';

@Controller('dreps')
export class DrepBudgetBallotsController {
  constructor(private readonly results: EkklesiaResultsReader) {}

  @Get(':drepId/budget-ballot-votes')
  votes(@Param('drepId', new ZodValidationPipe(voterIdParam)) id: string) {
    return this.results.votes(id);
  }
}
