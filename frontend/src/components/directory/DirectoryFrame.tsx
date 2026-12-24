'use client';
import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { DirectoryFigures } from './DirectoryFigures';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { BreadcrumbNoticeFrame } from '@/components/ui/BreadcrumbRow';
import { cx, focusRing } from '@/components/ui/classes';
import DirectoryToolbar from '@/components/molecules/DirectoryToolbar';
import { Link } from '@/navigation';
import { sectionTrail } from '@/lib/pageTrails';

export function DirectoryFrame({
  children,
  content,
}: {
  children: ReactNode;
  content?: {
    title: string;
    lead: string;
    home: string;
    filters: string;
    results: string;
    toolbar: ReactNode;
    introduction?: ReactNode;
    resultStatus?: ReactNode;
    resultsHeadingVisible?: boolean;
  };
}) {
  const t = useTranslations('directory');
  return (
    <BreadcrumbNoticeFrame
      data-directory-frame
      className="text-text-primary gap-space-6 py-space-6 flex min-w-0 flex-col"
      trail={
        <Breadcrumbs
          items={sectionTrail(
            content?.home ?? t('home'),
            content?.title ?? t('title'),
          )}
        />
      }
    >
      <header className="gap-space-3 flex flex-col items-start">
        <h1 className="type-title-xl">{content?.title ?? t('title')}</h1>
        <p className="type-body text-text-secondary max-w-[72ch]">
          {content?.lead ?? t('lead')}
        </p>
        {!content && (
          <Link
            href="/dreps"
            className={cx(
              'type-body text-action-primary rounded-small underline underline-offset-4',
              focusRing,
            )}
          >
            {t('what')}
          </Link>
        )}
        {content?.introduction}
      </header>
      {!content && (
        <section data-directory-slot="governance-figures" className="min-w-0">
          <h2 className="sr-only">{t('figures')}</h2>
          <DirectoryFigures />
        </section>
      )}
      {(!content || content.toolbar) && (
        <section data-directory-slot="discovery-toolbar" className="min-w-0">
          <h2 className="sr-only">{content?.filters ?? t('filters')}</h2>
          {content?.toolbar ?? <DirectoryToolbar />}
        </section>
      )}
      {content?.resultStatus}
      {/* Short result sets need enough room below the search to keep the
          browser from clamping the current scroll position. */}
      <section
        data-directory-slot="directory-results"
        className="min-h-[max(16rem,calc(100svh-40rem))] min-w-0 [overflow-anchor:none]"
      >
        <h2
          className={
            content?.resultsHeadingVisible
              ? 'type-title-md mb-space-4'
              : 'sr-only'
          }
        >
          {content?.results ?? t('results')}
        </h2>
        {children}
      </section>
    </BreadcrumbNoticeFrame>
  );
}
