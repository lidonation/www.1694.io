'use client';

import { useFormatter, useTranslations } from 'next-intl';

export function LiveStakeObservation({ asOf }: { asOf?: string | null }) {
  const t = useTranslations('liveStakeObservation');
  const format = useFormatter();
  if (!asOf || !Number.isFinite(Date.parse(asOf))) return null;
  return (
    <span className="type-caption text-text-secondary block">
      {t.rich('asOf', {
        date: format.dateTime(new Date(asOf), {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'UTC',
        }),
        time: (value) => <time dateTime={asOf}>{value}</time>,
      })}
    </span>
  );
}
