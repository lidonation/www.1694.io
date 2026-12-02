'use client';

import {
  FigureBySource,
  FigureSourceGrid,
} from '@/components/budget/FigureBySource';
import { FigureStub } from '@/components/budget/FigureStub';
import type { FigureBySourceProps } from '@/components/budget/figures.types';

const sample: FigureBySourceProps = {
  metric: 'Paid out',
  groupName: 'Cardano Builder DAO',
  groupReports: true,
  chain: {
    id: 'chain',
    readAt: '2026-11-19T00:00:00Z',
    value: { kind: 'ada', lovelace: '5541336000000' },
  },
  reports: [
    {
      id: 'report',
      label: "Cardano Builder DAO's own report",
      readAt: '2026-11-20T00:00:00Z',
      value: { kind: 'ada', lovelace: '5541337000000' },
    },
  ],
};

export default function BudgetFiguresVerification() {
  return (
    <div className="space-y-space-6 p-space-4">
      <h1 className="type-title-lg">
        Budget figures verification — sample data
      </h1>
      {(['light', 'dark'] as const).map((theme) => (
        <section
          key={theme}
          data-theme={theme}
          data-figure-theme={theme}
          className="bg-surface-page text-text-primary space-y-space-4 p-space-4"
        >
          <h2 className="type-title-md">{theme}</h2>
          <FigureSourceGrid>
            {(['below', 'beside', 'below'] as const).map(
              (arrangement, index) => (
                <div
                  data-figure-card
                  key={index}
                  className="bg-surface-raised border-border-subtle rounded-medium p-space-4 border"
                >
                  <p className="type-label mb-space-3">
                    {index === 2 ? 'Awards' : 'Paid out'}
                  </p>
                  <FigureBySource
                    {...sample}
                    arrangement={arrangement}
                    {...(index === 2
                      ? { reports: [], groupReports: false }
                      : {})}
                  />
                </div>
              ),
            )}
          </FigureSourceGrid>
          <FigureBySource {...sample} reports={[]} />
          <FigureBySource
            {...sample}
            chain={undefined}
            reports={[
              {
                ...sample.reports![0],
                value: {
                  kind: 'quote',
                  text: '11.1 M ADA across 34 proposals',
                },
              },
            ]}
          />
          <FigureStub metric="Paid out" state="not-published" />
          <FigureStub metric="Awards" state="not-imported" />
        </section>
      ))}
    </div>
  );
}
