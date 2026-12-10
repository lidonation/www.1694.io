import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { BreadcrumbNotice } from '@/components/ui/BreadcrumbRow';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { CONFIGURED_NETWORK } from '@/constants/urls';

// Source, network and freshness of a DRep record tab, shown in the page's
// breadcrumb row.
export function ChainSourceNotice({ update }: { update: ReactNode }) {
  const t = useTranslations('timeline');
  return (
    <BreadcrumbNotice>
      <div className="flex flex-wrap items-center gap-2">
        <span className="type-caption-strong bg-status-info-bg text-status-info rounded-pill px-3 py-1">
          {t('source', { network: CONFIGURED_NETWORK })}
        </span>
        {CONFIGURED_NETWORK === 'preview' ? (
          <NetworkLabel network="preview" />
        ) : null}
        <p className="type-caption text-text-secondary">{update}</p>
      </div>
    </BreadcrumbNotice>
  );
}
