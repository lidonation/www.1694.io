import { Global, Module } from '@nestjs/common';
import { BUDGET_SESSION_CONTEXT } from 'src/actions-proposals/budget-interaction.contract';
import { GovtoolSessionService } from './govtool-session.service';
import { GovtoolController } from './govtool.controller';

@Global()
@Module({
  controllers: [GovtoolController],
  providers: [
    GovtoolSessionService,
    { provide: BUDGET_SESSION_CONTEXT, useExisting: GovtoolSessionService },
  ],
  exports: [GovtoolSessionService, BUDGET_SESSION_CONTEXT],
})
export class GovtoolModule {}
