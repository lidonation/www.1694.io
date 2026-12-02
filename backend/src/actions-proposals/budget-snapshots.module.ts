import { Module } from '@nestjs/common';
import { BUDGET_SNAPSHOT_READER } from './budget-interaction.contract';
import { BudgetSnapshotStore } from './budget-snapshot.store';

@Module({
  providers: [
    BudgetSnapshotStore,
    { provide: BUDGET_SNAPSHOT_READER, useExisting: BudgetSnapshotStore },
  ],
  exports: [BudgetSnapshotStore, BUDGET_SNAPSHOT_READER],
})
export class BudgetSnapshotsModule {}
