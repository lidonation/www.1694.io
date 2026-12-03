'use client';
import { useCycleSummary } from '@/hooks/useCycleSummary';
import type { CycleFigure, CycleSummary } from '@/services/cycleSummary.types';
import { FigureBySource } from './FigureBySource';
import { FigureStub } from './FigureStub';
import { useOnchainTranslations } from './useOnchainTranslations';
import { BUILDER_DAO_ROUNDS } from '@/lib/fundingGroups';
import { adaLovelace } from '@/lib/proposalOnchain';
import type { ProposalOnchain } from '@/lib/proposalOnchain';
import type {
  BudgetFigureValue,
  FigureBySourceProps,
  FigureSource,
} from './figures.types';

function paid(summary?: CycleSummary): CycleFigure<string> | undefined {
  return summary?.kind === 'lump-sum'
    ? summary.cards.distribution.distributed
    : undefined;
}
// Reported figures are ADA when they are a safe numeric amount and are
// quoted verbatim otherwise, so an out-of-range number is never re-scaled.
function reportedValue(value: number | string): BudgetFigureValue {
  return typeof value === 'number' &&
    Number.isSafeInteger(Math.round(value * 1e6))
    ? { kind: 'ada', lovelace: adaLovelace(value) }
    : { kind: 'quote', text: String(value) };
}
export function ProposalAwardRounds({
  group,
  groupName,
  overallReports = [],
}: {
  group: string;
  groupName: string;
  overallReports?: ProposalOnchain['overallReportedFigures'];
}) {
  const t = useOnchainTranslations();
  const [roundOne, roundTwo] = BUILDER_DAO_ROUNDS;
  const first = useCycleSummary(group, roundOne);
  const second = useCycleSummary(group, roundTwo);
  const values = [paid(first.data), paid(second.data)];
  // The chain sum exists only when both full round figures exist.
  const both =
    values[0] && 'value' in values[0] && values[1] && 'value' in values[1]
      ? [values[0], values[1]]
      : null;
  return (
    <div className="space-y-space-4">
      {(['round1', 'round2', 'bothRounds'] as const).map((key, index) => {
        const value = values[index];
        let chain: FigureBySourceProps['chain'];
        if (index < 2 && value && 'value' in value)
          chain = {
            id: value.source.url,
            readAt: value.source.readAt,
            value: { kind: 'ada', lovelace: value.value },
          };
        else if (index === 2 && both)
          chain = {
            id: 'both-rounds',
            readAt: both
              .map((row) => row.source.readAt)
              .sort()
              .at(-1)!,
            value: {
              kind: 'ada',
              lovelace: (
                BigInt(both[0].value) + BigInt(both[1].value)
              ).toString(),
            },
          };
        const summary = index === 0 ? first.data : second.data;
        const comparison =
          index < 2
            ? summary?.bySource.find(
                (item) => item.metric === 'distributed_ada',
              )
            : undefined;
        const reports: FigureSource[] =
          comparison?.reports.map(({ figure }) => ({
            id: `${figure.source.url}-${figure.value}`,
            label: figure.source.name,
            readAt: figure.source.readAt,
            value: reportedValue(figure.value),
          })) ?? [];
        if (index === 2)
          reports.push(
            ...overallReports
              .filter((report) =>
                ['distributed', 'distributed_ada'].includes(report.metric),
              )
              .map((report) => ({
                id: `${report.url}-${report.metric}`,
                label: report.sourceName,
                readAt: report.readAt,
                value: reportedValue(report.value),
              })),
          );
        let sourceLabel = '';
        if (index === 2) sourceLabel = t('combinedRounds');
        else if (value && 'value' in value) sourceLabel = value.source.name;
        return (
          <div key={key} className="space-y-space-2">
            <p className="type-label">{t(key)}</p>
            {!chain && <FigureStub metric={t(key)} state="not-imported" />}
            <FigureBySource
              metric={t(key)}
              groupName={groupName}
              groupReports
              chain={chain}
              reports={reports}
            />
            {chain && (
              <p className="type-caption text-text-secondary">{sourceLabel}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
