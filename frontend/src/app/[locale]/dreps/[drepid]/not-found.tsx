'use client';

import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useRouter } from '@/navigation';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Button } from '@/components/ui/Button';
import { NetworkLabel } from '@/components/ui/NetworkLabel';
import { SearchField } from '@/components/ui/SearchField';
import { StatePanel } from '@/components/ui/StatePanel';
import { headerDestinations as routes } from '@/components/layout/header.types';
import { listSearchHref } from '@/lib/listSearch';

export default function UnknownDRep({ drepId }: { drepId?: string } = {}) {
  const params = useParams<{ drepid: string }>();
  const drepid = drepId ?? params.drepid ?? '';
  const [query, setQuery] = useState(drepid);
  const router = useRouter();
  const t = useTranslations('system');
  return (
    <div className="pt-space-6 pb-space-9" data-system-page="unknown-drep">
      <Breadcrumbs
        items={[
          { label: t('home'), href: routes.home },
          { label: t('dreps'), href: routes.dreps },
          { label: drepid },
        ]}
      />
      <div className="mt-space-8 max-w-[40rem]">
        <StatePanel variant="page" headingLevel={1} title={t('unknownDRep')}>
          <p className="type-mono mt-space-1 wrap-anywhere">{drepid}</p>
          <p className="mt-space-3 gap-space-2 flex flex-wrap items-center">
            {t('lookedUpOn')} <NetworkLabel network={CONFIGURED_NETWORK} />
          </p>
          <p className="mt-space-3">{t('unknownDRepHint')}</p>
          <form
            className="mt-space-5 gap-space-3 flex flex-wrap items-center"
            onSubmit={(event) => {
              event.preventDefault();
              router.push(listSearchHref(routes.dreps, query.trim()));
            }}
          >
            <div className="min-w-0 flex-1 basis-56">
              <SearchField
                label={t('searchDReps')}
                placeholder={t('searchDReps')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <Button type="submit">{t('search')}</Button>
          </form>
        </StatePanel>
      </div>
    </div>
  );
}
