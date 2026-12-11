import { Global, Module } from '@nestjs/common';
import { BUDGET_SESSION_CONTEXT } from 'src/actions-proposals/budget-interaction.contract';
import { GovtoolSessionService } from './govtool-session.service';
import { GovtoolController } from './govtool.controller';
import { BlockfrostModule } from '../blockfrost/blockfrost.module';

@Global()
@Module({
  imports: [BlockfrostModule],
  controllers: [GovtoolController],
  providers: [
    GovtoolSessionService,
    {
      provide: BUDGET_SESSION_CONTEXT,
      inject: [GovtoolSessionService],
      useFactory: (service: GovtoolSessionService) => ({
        resolve: (session: Parameters<GovtoolSessionService['resolve']>[0]) =>
          service.resolve(session, false),
      }),
    },
  ],
  exports: [GovtoolSessionService, BUDGET_SESSION_CONTEXT],
})
export class GovtoolModule {}
