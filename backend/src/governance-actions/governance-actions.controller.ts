import { Controller, Get, Query } from '@nestjs/common';
import { ZodValidationPipe } from 'src/common/validation';
import {
  governanceActionsQuerySchema,
  type GovernanceActionsQuery,
} from './governance-actions.schemas';
import { GovernanceActionsService } from './governance-actions.service';

@Controller('governance-actions')
export class GovernanceActionsController {
  constructor(private readonly actions: GovernanceActionsService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(governanceActionsQuerySchema))
    query: GovernanceActionsQuery,
  ) {
    return this.actions.list(query);
  }
}
