import { Module } from '@nestjs/common';
import { GatewayActionsModule } from '../governance/gateway-actions.module';
import { ConstitutionComparisons } from './constitution-comparisons.service';
import { ConstitutionController } from './constitution.controller';
import { ConstitutionLedgerService } from './constitution-ledger.service';
import { ConstitutionService } from './constitution.service';
import { ConstitutionTexts } from './constitution-texts.service';

@Module({
  imports: [GatewayActionsModule],
  controllers: [ConstitutionController],
  providers: [
    ConstitutionService,
    ConstitutionComparisons,
    ConstitutionLedgerService,
    ConstitutionTexts,
  ],
  exports: [ConstitutionService],
})
export class ConstitutionModule {}
