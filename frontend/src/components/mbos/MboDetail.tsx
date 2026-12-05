'use client';

import { useTranslations } from 'next-intl';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { SelectButton } from '@/components/ui/SelectButton';
import { Alert } from '@/components/ui/Alert';
import { Link } from '@/navigation';
import { cx, focusRing } from '@/components/ui/classes';
import { useMboUrl } from '@/hooks/useMboUrl';
import { mboDirectoryPath, mboPageFrame } from '@/lib/mboRoutes';
import type { MboGroup } from '@/lib/mboGroups';

export function MboDetail({ group }: { group: MboGroup }) {
  const t = useTranslations('mboRoutes');
  const shell = useTranslations('shell');
  const { state, write, dropped } = useMboUrl(true);
  const selected = state.cycle ?? group.defaultCycle;
  const cycle = group.cycles.find((item) => item.slug === selected);
  const unknown = dropped.includes('cycle') || Boolean(state.cycle && !cycle);
  const frame = mboPageFrame(group, {
    home: shell('home'),
    title: shell('mbos'),
  });
  return (
    <div className="gap-space-6 py-space-6 text-text-primary flex min-w-0 flex-col">
      <Breadcrumbs items={frame.breadcrumbs} />
      <header className="gap-space-3 flex flex-col">
        <h1 lang="en" translate="no" className="type-title-xl">
          {group.name}
        </h1>
        <p lang="en" translate="no" className="type-body text-text-secondary">
          {group.description}
        </p>
      </header>
      <Link
        href={mboDirectoryPath}
        className={cx(
          'text-action-primary rounded-small underline underline-offset-4',
          focusRing,
        )}
      >
        {t('allGroups')}
      </Link>
      {unknown && (
        <Alert kind="info" title={t('cycle')}>
          {t('unknownCycle')}
        </Alert>
      )}
      {group.cycles.length > 0 && (
        <SelectButton
          label={t('cycle')}
          value={cycle?.slug ?? 'default'}
          options={[
            { value: 'default', label: t('defaultCycle') },
            ...group.cycles.map((item) => ({
              value: item.slug,
              label: item.label,
            })),
          ]}
          onValueChange={(value) =>
            write({ cycle: value === 'default' ? undefined : value })
          }
        />
      )}
      {cycle && !unknown && (
        <section aria-label={t('cycle')}>
          <h2 lang="en" translate="no" className="type-title-sm">
            {cycle.label}
          </h2>
        </section>
      )}
    </div>
  );
}
