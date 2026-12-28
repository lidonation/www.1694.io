import { Module } from '@nestjs/common';
import { TreasuryTrackingModule } from '../treasury-tracking/treasury-tracking.module';
import { DifferenceAlerts } from './difference-alerts';
import { SundaeClient } from './sundae.client';
import { SundaeStore } from './sundae.store';
import { TreasurySundaeWorker } from './treasury-sundae.worker';

/** Sundae's project text and the daily comparison: docs/specs/864-treasury-tracking.md. */
@Module({
  imports: [TreasuryTrackingModule],
  providers: [
    DifferenceAlerts,
    { provide: SundaeClient, useFactory: () => new SundaeClient() },
    SundaeStore,
    TreasurySundaeWorker,
  ],
})
export class TreasurySundaeModule {}
