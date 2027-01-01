'use client';

import { useTranslations } from 'next-intl';
import { moneyValues } from '@/components/formatting/Money';
import { ExternalLink } from '@/components/ui/ExternalLink';
import type { LinkOf } from '@/lib/entityNetwork';
import { hostOf, recordHandoff } from '@/lib/external/recordHandoff';

/** The public pages a fact comes from. */
export function Sources({ urls }: { urls: string[] }) {
  const t = useTranslations('entityDirectory.network');
  return urls.map((url) => {
    const host = hostOf(url);
    const handoff = host ? recordHandoff(url, host) : undefined;
    return (
      handoff && (
        <ExternalLink key={url} handoff={handoff} label={t('source', { host })}>
          {t('source', { host })}
        </ExternalLink>
      )
    );
  });
}

/** What one source gave, a line for each currency and meaning. */
export function Received({ link }: { link: LinkOf<'received'> }) {
  const work = useTranslations('entityBodyOfWork');
  const t = useTranslations('entityDirectory.network');
  return (
    <span className="type-body-small flex min-w-0 flex-col">
      {link.totals.map(({ meaning, currency, value }) => (
        <span key={`${meaning} ${currency}`}>
          {work.rich(
            `amount.${meaning}`,
            moneyValues({ amount: { value, currency } }),
          )}
        </span>
      ))}
      {link.notPublished > 0 && (
        <span className="text-text-secondary">
          {work('cards.notPublished', { count: link.notPublished })}
        </span>
      )}
      {link.shared && (
        <span className="text-text-secondary">
          {link.shared.inTotals
            ? t('splitNotPublished')
            : work('cards.shared', { count: link.shared.awards })}
        </span>
      )}
    </span>
  );
}
