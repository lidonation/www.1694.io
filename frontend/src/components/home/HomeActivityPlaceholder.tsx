'use client';

import type { FocusEventHandler, ReactNode, Ref } from 'react';
import { useTranslations } from 'next-intl';
import { headerDestinations as routes } from '@/components/layout/header.types';
import { Link } from '@/components/ui/Link';
import { TimelineSkeleton } from '@/components/ui/ShapedLoader';
import './panels.css';

export function RecentActivitySection({
  pending = false,
  sectionRef,
  headingRef,
  onFocusCapture,
  children,
}: {
  /** Streaming placeholder: same shape, distinct ids, no live-panel hooks. */
  pending?: boolean;
  sectionRef?: Ref<HTMLElement>;
  headingRef?: Ref<HTMLHeadingElement>;
  onFocusCapture?: FocusEventHandler<HTMLElement>;
  children: ReactNode;
}) {
  const t = useTranslations('homePanels');
  const headingId = pending ? 'home-recent-pending' : 'home-recent';
  return (
    <section
      ref={sectionRef}
      onFocusCapture={onFocusCapture}
      aria-labelledby={headingId}
      className="min-w-0"
      data-home-activity={pending ? undefined : ''}
      data-home-panel-loading={pending ? 'activity' : undefined}
    >
      <h2
        ref={headingRef}
        tabIndex={-1}
        id={headingId}
        className="home-section-title type-title-lg text-text-primary outline-focus-ring"
      >
        {t('recent')}
      </h2>
      <p className="type-body text-text-secondary mt-space-2 mb-space-4">
        {t('recentBody')}
      </p>
      {children}
      <div className="border-border-subtle py-space-5 border-t">
        <Link href={routes.pulse} arrow>
          {t('all')}
        </Link>
      </div>
    </section>
  );
}

/**
 * Recent activity's own loading shape while its server seed streams. Like the
 * outlook placeholder it touches no query, so the streamed seed hydrates during
 * the server render.
 */
export function HomeActivityPlaceholder() {
  const t = useTranslations('homePanels');
  return (
    <RecentActivitySection pending>
      <TimelineSkeleton label={t('loading')} />
    </RecentActivitySection>
  );
}
