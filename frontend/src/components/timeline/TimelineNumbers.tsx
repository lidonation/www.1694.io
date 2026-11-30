'use client';
import { useTranslations } from 'next-intl';
import { SignedAdaAmount } from './SignedAdaAmount';
import type { TimelineSummary } from '../../../../backend/src/common/drep-timeline.contract';
import { cx } from '@/components/ui/classes';

const FIGURE_EPOCHS = 6;

function FigureBar({
  label,
  value,
  total,
  tone,
}: {
  label: string;
  value: number;
  total: number;
  tone?: string;
}) {
  return (
    <div className="type-caption grid grid-cols-[5rem_minmax(0,1fr)_auto] items-center gap-2">
      <span>{label}</span>
      <span
        aria-hidden="true"
        className="bg-surface-sunken h-2 overflow-hidden rounded-full"
      >
        <span
          className={cx('block h-full', tone ?? 'bg-action-primary')}
          style={{
            width: `${total > 0 ? Math.min(100, (100 * value) / total) : 0}%`,
          }}
        />
      </span>
      <span>{value}</span>
    </div>
  );
}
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
    <div className="flex flex-col gap-5">
      <p className="type-caption text-text-secondary">
        {t(automatic ? 'automaticSource' : 'numbersSource')}
      </p>
      {!automatic && votes && (
        <>
          <section className="flex flex-col gap-2">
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
          <section className="flex flex-col gap-2">
            <h4 className="type-label">{t('byEpoch')}</h4>
            <ol className="grid grid-cols-6 gap-2">
              {six.map((item) => (
                <li
                  key={item.epoch}
                  className="type-caption flex min-w-0 flex-col items-center gap-1"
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
          <section className="flex flex-col gap-2">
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
      <section className="flex flex-col gap-2">
        <h4 className="type-label">{t('changes')}</h4>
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
      </section>
    </div>
  );
}
