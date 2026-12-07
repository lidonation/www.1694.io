import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { MetadataFetcher } from '../drep/metadata-fetcher';
import { ConstitutionComparisons } from './constitution-comparisons.service';
import { ConstitutionController } from './constitution.controller';
import { ConstitutionLedgerService } from './constitution-ledger.service';
import { ConstitutionService } from './constitution.service';
import { ConstitutionTexts } from './constitution-texts.service';

@Module({
  imports: [HttpModule],
  controllers: [ConstitutionController],
  providers: [
    ConstitutionService,
    ConstitutionComparisons,
    ConstitutionLedgerService,
    ConstitutionTexts,
    MetadataFetcher,
  ],
})
export class ConstitutionModule {}
