'use client';

import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { mobileDestinations } from '@/components/layout/mobile-menu.types';
import { useFigureTranslations } from './useFigureTranslations';
import type { FigureStubProps } from './figures.types';

export function FigureStub({ metric, state, sourceName }: FigureStubProps) {
  const t = useFigureTranslations();
  const unpublished = state === 'not-published';
  const missingName = t(unpublished ? 'unpublishedName' : 'unimportedName', {
    metric,
  });
  return (
    <figure
      aria-label={
        sourceName
          ? t('figureName', { source: sourceName, value: missingName })
          : missingName
      }
      className="text-text-primary gap-space-2 flex min-w-0 flex-col items-start"
    >
      <Badge kind="neutral" outlined mark="ring">
        {t(unpublished ? 'notPublished' : 'notImported')}
      </Badge>
      <figcaption className="type-body-small min-w-0 wrap-anywhere">
        {t(unpublished ? 'unpublishedExplanation' : 'unimportedExplanation')}
      </figcaption>
      {unpublished && (
        <span className="inline-flex items-center [&>a]:min-h-11">
          <Link href={mobileDestinations.entities}>{t('linkWallet')}</Link>
        </span>
      )}
    </figure>
  );
}
