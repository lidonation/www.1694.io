'use client';

import { useTranslations } from 'next-intl';
import { ExternalLink } from '@/components/ui/ExternalLink';
import { DateValue } from '@/components/formatting/Values';
import { recordHandoff } from '@/lib/external/recordHandoff';

/** One dated source: the link says where it goes, then when it was checked. */
export function MboSourceLine({
  url,
  readAt,
  label,
  note,
}: {
  url: string;
  readAt: string;
  /** A source's own English name; without one the link names its host. */
  label?: string;
  note?: string;
}) {
  const t = useTranslations('mboDetail');
  const host = hostOf(url);
  const handoff = host ? recordHandoff(url, host) : undefined;
  const text = label ?? t('source', { host });
  return (
    <div className="type-body-small min-w-0 wrap-anywhere">
      {handoff ? (
        <ExternalLink handoff={handoff} label={text}>
          {label ? (
            <span lang="en" translate="no">
              {label}
            </span>
          ) : (
            text
          )}
        </ExternalLink>
      ) : (
        <span lang="en" translate="no">
          {text}
        </span>
      )}
      <p className="text-text-secondary">
        {t('checked')} <DateValue value={readAt} hideEpoch />
      </p>
      {note && (
        <p lang="en" translate="no" className="text-text-secondary">
          {note}
        </p>
      )}
    </div>
  );
}

export function hostOf(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}
