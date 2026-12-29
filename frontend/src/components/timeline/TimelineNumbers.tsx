'use client';
import { useTranslations } from 'next-intl';
import { SignedAdaAmount } from './SignedAdaAmount';
import type { TimelineSummary } from '../../../../backend/src/common/drep-timeline.contract';
import { FigureBar } from '@/components/figures/FigureBar';

const FIGURE_EPOCHS = 6;

export function TimelineNumbers({
  summary,
  automatic = false,
}: {
  summary: TimelineSummary;
  automatic?: boolean;
}) {
  const t = useTranslations('timeline');
  const voteTones = {
    yes: 'bg-status-success',
    no: 'bg-status-danger',
    abstain: 'bg-text-secondary',
  };
  const votes = summary.votes;
  const changes = summary.delegationChanges;
  const current = votes?.byEpoch.at(-1)?.epoch;
  const counts = new Map(
    votes?.byEpoch.map((item) => [item.epoch, item.count]),
  );
  const oldest = Math.max(0, (current ?? 0) - (FIGURE_EPOCHS - 1));
  // Always the latest six epochs (fewer near genesis), zero-filled.
  const six =
    current === undefined
      ? []
      : Array.from({ length: current - oldest + 1 }, (_, index) => ({
          epoch: oldest + index,
          count: counts.get(oldest + index) ?? 0,
        }));
  const max = Math.max(1, ...six.map((item) => item.count));
  return (
    <div className="gap-space-5 flex flex-col">
      <p className="type-caption text-text-secondary">
        {t(automatic ? 'automaticSource' : 'numbersSource')}
      </p>
      {!automatic && votes && (
        <>
          <section className="gap-space-2 flex flex-col">
            <h4 className="type-label">{t('cast')}</h4>
            <p className="type-title-md">{votes.total}</p>
            {(['yes', 'no', 'abstain'] as const).map((key) => (
              <FigureBar
                key={key}
                label={t(key === 'abstain' ? 'abstained' : key)}
                value={votes[key]}
                total={votes.total}
                tone={voteTones[key]}
              />
            ))}
          </section>
          <section className="gap-space-2 flex flex-col">
            <h4 className="type-label">{t('byEpoch')}</h4>
            <ol className="gap-space-2 grid grid-cols-6">
              {six.map((item) => (
                <li
                  key={item.epoch}
                  className="type-caption gap-space-1 flex min-w-0 flex-col items-center"
                >
                  <span>{item.count}</span>
                  <span
                    className="flex h-12 w-full items-end"
                    aria-hidden="true"
                  >
                    <span
                      className="bg-action-primary w-full"
                      style={{ height: `${(100 * item.count) / max}%` }}
                    />
                  </span>
                  <span>{item.epoch}</span>
                </li>
              ))}
            </ol>
          </section>
          <section className="gap-space-2 flex flex-col">
            <h4 className="type-label">{t('rationale')}</h4>
            <FigureBar
              label={t('rationaleCount', {
                with: votes.withRationale,
                total: votes.total,
              })}
              value={votes.withRationale}
              total={votes.total}
            />
          </section>
        </>
      )}
      <section className="gap-space-2 flex flex-col">
        <h4 className="type-label">{t('changes')}</h4>
        {changes ? (
          <>
            <p className="type-caption text-text-secondary">
              {t('epochRange', {
                newest: changes.toEpoch,
                oldest: changes.fromEpoch,
              })}
            </p>
            <FigureBar
              label={t('joined')}
              value={changes.joined}
              total={changes.joined + changes.left}
            />
            <FigureBar
              label={t('left')}
              value={changes.left}
              total={changes.joined + changes.left}
            />
            <p className="type-body-small">
              {t('net')} <SignedAdaAmount lovelace={changes.netLovelace} />
            </p>
          </>
        ) : (
          <p className="type-body-small text-text-secondary">
            {t('changesUnavailable')}
          </p>
        )}
      </section>
    </div>
  );
}
