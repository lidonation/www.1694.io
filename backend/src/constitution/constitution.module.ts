import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConstitutionController } from './constitution.controller';
import { ConstitutionLedgerService } from './constitution-ledger.service';
import { ConstitutionService } from './constitution.service';

@Module({
  imports: [HttpModule],
  controllers: [ConstitutionController],
  providers: [ConstitutionService, ConstitutionLedgerService],
})
export class ConstitutionModule {}
