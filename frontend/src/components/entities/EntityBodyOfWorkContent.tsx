'use client';

import { useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { StatePanel } from '@/components/ui/StatePanel';
import {
  fromSource,
  nothingOnRecord,
  workByAward,
  workRows,
  type AwardSource,
  type EntityBodyOfWork,
} from '@/lib/entityBodyOfWork';
import { getEntityBodyOfWork } from '@/services/requests/getEntityBodyOfWork';
import { EntityLinkBlock } from './EntityLinkBlock';
import { useEntityAccess } from './EntityOwnership';
import { EntityWorkRequest } from './EntityWorkRequest';
import { CardanoUse } from './bodyOfWork/CardanoUse';
import { FundingSourceCards } from './bodyOfWork/FundingSourceCards';
import { WorkSection } from './bodyOfWork/WorkSection';
import { WorkSources } from './bodyOfWork/WorkSources';
import { WorkTable } from './bodyOfWork/WorkTable';

/** Managers only: the API refuses a request from anyone else. */
function SuggestWork({
  slug,
  name,
  work,
}: {
  slug: string;
  name: string;
  work: EntityBodyOfWork;
}) {
  const t = useTranslations('entityBodyOfWork.suggest');
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  if (!useEntityAccess()?.isManager) return null;
  return (
    <WorkSection name="suggest" title={t('title')}>
      <p className="type-body-small text-text-secondary">{t('body')}</p>
      <Button ref={button} variant="secondary" onClick={() => setOpen(true)}>
        {t('link')}
      </Button>
      {open && (
        <EntityWorkRequest
          slug={slug}
          name={name}
          work={work}
          onClose={() => setOpen(false)}
          finalFocus={() => button.current}
        />
      )}
    </WorkSection>
  );
}

function Loaded({ work, name }: { work: EntityBodyOfWork; name: string }) {
  const t = useTranslations('entityBodyOfWork');
  const [chosen, setChosen] = useState<AwardSource>();
  const rows = useMemo(() => workRows(work), [work]);
  const workOf = useMemo(() => workByAward(work), [work]);
  // A later read can fail for the chosen source. Its card is no button then, so the filter must not stay.
  const source = work.sources.funding.find(
    (funding) => funding.source === chosen && funding.availability === 'read',
  )?.source;
  const sourceRows = useMemo(() => fromSource(rows, source), [rows, source]);
  if (nothingOnRecord(work))
    return (
      <StatePanel title={t('empty.title')} headingLevel={2}>
        {t('empty.body', { name })}
      </StatePanel>
    );
  return (
    <>
      {work.groups.map((group) => (
        <EntityLinkBlock
          key={group.slug}
          to="group"
          name={group.name}
          groupSlug={group.slug}
          headingLevel={2}
        />
      ))}
      <CardanoUse work={work} name={name} workOf={workOf} />
      <FundingSourceCards
        sources={work.sources.funding}
        selected={source}
        onSelect={setChosen}
      />
      <WorkTable
        rows={sourceRows}
        source={source}
        work={work}
        workOf={workOf}
      />
      <WorkSources sources={work.sources} />
    </>
  );
}

export function EntityBodyOfWorkContent({
  slug,
  name,
}: {
  slug: string;
  name: string;
}) {
  const t = useTranslations('entityBodyOfWork');
  const query = useQuery({
    queryKey: ['entity-body-of-work', slug],
    queryFn: () => getEntityBodyOfWork(slug),
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });
  let state = 'loaded';
  if (query.isPending) state = 'loading';
  else if (!query.data) state = 'failed';
  return (
    <div
      className="gap-space-8 flex min-w-0 flex-col"
      data-entity-work-state={state}
    >
      {state === 'loading' && (
        <LoadingPlaceholder label={t('loading')}>
          <Skeleton className="h-40" />
          <Skeleton className="h-96" />
        </LoadingPlaceholder>
      )}
      {state === 'failed' && (
        <StatePanel
          title={t('failed.title')}
          headingLevel={2}
          actions={[
            {
              variant: 'secondary',
              children: t('failed.retry'),
              onClick: () => query.refetch(),
            },
          ]}
        >
          {t('failed.body')}
        </StatePanel>
      )}
      {query.data && <Loaded work={query.data} name={name} />}
      {query.data && <SuggestWork slug={slug} name={name} work={query.data} />}
    </div>
  );
}
