'use client';

import { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useRouter } from '@/navigation';
import { Button } from '@/components/ui/Button';
import { useConstitutionReaderTranslations } from '@/lib/constitutionReaderMessages';
import { constitutionPath } from '@/lib/constitutionReader';
import { VersionPicker, type VersionOption } from './VersionPickers';

export type ComparisonPair = { from: string | null; to: string | null };

export function ComparisonPickers({
  options,
  pair,
}: {
  options: VersionOption[];
  pair: ComparisonPair;
}) {
  const t = useConstitutionReaderTranslations();
  const router = useRouter();
  const search = useSearchParams();
  const choose = ({ from, to }: ComparisonPair) => {
    if (from === pair.from && to === pair.to) return;
    const query = new URLSearchParams();
    if (from) query.set('from', from);
    if (to) query.set('to', to);
    if (search.get('view') === 'side') query.set('view', 'side');
    router.push(`${constitutionPath}?${query}`, { scroll: false });
  };
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Set once the client has hydrated, so browser tests wait before typing.
    root.current?.setAttribute('data-comparison-hydrated', 'true');
  }, []);
  const valid = (value: string | null) =>
    options.some(({ id }) => id === value) ? value : null;
  return (
    <div
      ref={root}
      role="group"
      aria-label={t('compareBox')}
      className="gap-space-3 grid items-end md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
    >
      <VersionPicker
        label={t('from')}
        options={options}
        value={valid(pair.from)}
        onValueChange={(from) => choose({ ...pair, from })}
      />
      <div className="md:mb-space-2 justify-self-start">
        <Button
          variant="secondary"
          disabled={
            !valid(pair.from) || !valid(pair.to) || pair.from === pair.to
          }
          onClick={() => choose({ from: pair.to, to: pair.from })}
        >
          {t('swap')}
        </Button>
      </div>
      <VersionPicker
        label={t('to')}
        options={options}
        value={valid(pair.to)}
        onValueChange={(to) => choose({ ...pair, to })}
      />
    </div>
  );
}
