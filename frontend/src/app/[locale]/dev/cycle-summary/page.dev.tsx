'use client';

import { CycleSummaryCards } from '@/components/budget/CycleSummary';
import { closed, lump, open, unpublished } from '@/tests/fixtures/cycleSummary';

export default function CycleSummaryVerification() {
  const hidden = structuredClone(lump);
  hidden.cards.distribution.distributed = unpublished;
  hidden.bySource = [];
  return (
    <div className="p-space-4 space-y-space-6">
      <h1 className="type-title-lg">
        Cycle summary verification — sample data
      </h1>
      {(['light', 'dark'] as const).map((theme) => (
        <div
          data-theme={theme}
          key={theme}
          className="bg-surface-page text-text-primary p-space-4 space-y-space-5"
        >
          {(
            [
              ['0', closed],
              ['1', lump],
              ['2', open],
              ['3', hidden],
            ] as const
          ).map(([sampleId, data]) => (
            <div data-summary-sample={sampleId} key={sampleId}>
              <CycleSummaryCards
                data={data}
                groupName={data.group}
                cycleLabel="Round 1"
                steps={[{ key: 'community-poll', label: 'Community decision' }]}
              />
            </div>
          ))}
          <div data-summary-state="loading">
            <CycleSummaryCards loading groupName="Sample" />
          </div>
          <div data-summary-state="error">
            <CycleSummaryCards data={closed} error groupName="Sample" />
          </div>
        </div>
      ))}
    </div>
  );
}
