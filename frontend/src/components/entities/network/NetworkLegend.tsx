'use client';

import { useTranslations } from 'next-intl';
import { LinkSample, ShapeSample } from './NetworkMarks';
import { raisedPanel } from '@/components/ui/classes';

const shapes = ['funder', 'entity', 'ring', 'person'] as const;
const lines = ['received', 'administered', 'related', 'role'] as const;

export function NetworkLegend({ currency }: { currency: string }) {
  const t = useTranslations('entityDirectory.network.legend');
  return (
    <section className={raisedPanel}>
      <h2 className="type-body-strong">{t('title')}</h2>
      <ul className="gap-x-space-5 gap-y-space-3 pt-space-3 type-body-small flex min-w-0 flex-wrap">
        {shapes.map((shape) => (
          <li key={shape} className="gap-space-2 flex items-center">
            <ShapeSample shape={shape} />
            {t(shape, { currency })}
          </li>
        ))}
        {lines.map((kind) => (
          <li key={kind} className="gap-space-2 flex items-center">
            <LinkSample kind={kind} />
            {t(kind)}
          </li>
        ))}
      </ul>
      <p className="type-body-small text-text-secondary pt-space-3">
        {t('note')}
      </p>
    </section>
  );
}
