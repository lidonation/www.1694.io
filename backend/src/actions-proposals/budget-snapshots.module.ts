import { Module } from '@nestjs/common';
import { BUDGET_SNAPSHOT_READER } from './budget-interaction.contract';
import { BudgetSnapshotStore } from './budget-snapshot.store';
import { CertifiedBudgetSnapshotReader } from './certified-budget-snapshot.reader';

@Module({
  providers: [
    BudgetSnapshotStore,
    { provide: BUDGET_SNAPSHOT_READER, useExisting: BudgetSnapshotStore },
    CertifiedBudgetSnapshotReader,
  ],
  exports: [
    BudgetSnapshotStore,
    BUDGET_SNAPSHOT_READER,
    CertifiedBudgetSnapshotReader,
  ],
})
export class BudgetSnapshotsModule {}
