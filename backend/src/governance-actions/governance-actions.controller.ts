import { Controller, Get, Param, Query } from '@nestjs/common';
import { ZodValidationPipe } from 'src/common/validation';
import {
  governanceActionsQuerySchema,
  type GovernanceActionsQuery,
} from './governance-actions.schemas';
import { GovernanceActionRecordService } from './governance-action-record.service';
import { GovernanceActionsService } from './governance-actions.service';

@Controller('governance-actions')
export class GovernanceActionsController {
  constructor(
    private readonly actions: GovernanceActionsService,
    private readonly records: GovernanceActionRecordService,
  ) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(governanceActionsQuerySchema))
    query: GovernanceActionsQuery,
  ) {
    return this.actions.list(query);
  }

  @Get(':id')
  read(@Param('id') id: string) {
    return this.records.read(id);
  }
}
