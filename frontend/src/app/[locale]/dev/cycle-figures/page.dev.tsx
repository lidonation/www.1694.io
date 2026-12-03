'use client';
import { CycleFiguresCards } from '@/components/budget/CycleFigures';
import { chartSample } from '@/tests/fixtures/cycleFigures';
import months from '@/tests/fixtures/cycleMonths.json';
export default function CycleFiguresVerification() {
  const sample = structuredClone(chartSample);
  sample.summary.series.withdrawalsByMonth!.value = months;
  return (
    <div className="p-space-4 bg-surface-page text-text-primary">
      <h1 className="type-title-lg">Cycle figures — verification sample</h1>
      <CycleFiguresCards
        data={sample}
        groupName="Sample"
        steps={[
          { key: 'submitted', label: 'Submitted' },
          { key: 'enacted', label: 'Enacted' },
        ]}
      />
    </div>
  );
}
