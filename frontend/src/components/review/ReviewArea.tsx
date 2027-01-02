'use client';

import { useEffect, type ReactNode } from 'react';
import { ReviewCrumbs, ReviewLoading } from './ReviewChrome';
import { usePathname } from 'next/navigation';
import { Link as LocaleLink, useRouter } from '@/navigation';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SelectButton } from '@/components/ui/SelectButton';
import { StatePanel } from '@/components/ui/StatePanel';
import { cx, focusRing } from '@/components/ui/classes';
import {
  loadFailedBody,
  queueName,
  sectionIntros,
  sectionLabels,
  unbuiltSections,
} from '@/lib/reviewCopy';
import {
  isReviewSection,
  reviewPath,
  reviewQueues,
  reviewSections,
  type ReviewSection,
} from '@/lib/reviewRoutes';
import {
  countedQueues,
  isCountedQueue,
  type ReviewCounts,
} from '@/services/requests/reviewer';
import { ChangesItemPage, ChangesList } from './ChangesQueue';
import { ClaimItem, ClaimsList } from './ClaimsQueue';
import { DisputeItem, DisputesList } from './DisputesQueue';
import { PlutusItemPage, PlutusList } from './PlutusQueue';
import { ReviewEntityMerge } from './ReviewEntityMerge';
import { ReviewEntitiesList, ReviewEntityPage } from './ReviewEntities';
import { TiesList, TieItemPage } from './TiesQueue';
import { KindItemPage, KindsList } from './KindsQueue';
import { MatchesList, MatchItemPage } from './MatchesQueue';
import { useReviewCounts, useReviewSession } from './useReview';

/** Every /review address: the API decides who may see it (spec 18 decisions 2 and 16). */
export function ReviewArea({
  section,
  id,
  merge,
  mergeWith,
}: {
  section?: ReviewSection;
  id?: string;
  merge?: boolean;
  mergeWith?: string;
}) {
  const pathname = usePathname();
  const { settling, identity } = useReviewSession();
  const counts = useReviewCounts();
  if (settling || counts.isPending) return <ReviewLoading />;
  if (counts.data === null) return <SiteNotFound pathname={pathname} />;
  if (!counts.data)
    return (
      <div className="base_container py-space-6" lang="en">
        <StatePanel
          headingLevel={1}
          title="We could not load the review queues"
          actions={[
            { onClick: () => void counts.refetch(), children: 'Try again' },
          ]}
        >
          {loadFailedBody}
        </StatePanel>
      </div>
    );
  if (!section) return <FirstQueue counts={counts.data} />;
  return (
    <div
      key={identity}
      lang="en"
      className="base_container text-text-primary py-space-6 gap-space-5 flex min-w-0 flex-col wrap-anywhere"
    >
      {section === 'entities' && id && merge ? (
        <ReviewEntityMerge
          key={`${id}:${mergeWith ?? ''}`}
          slug={id}
          other={mergeWith}
        />
      ) : id ? (
        <ReviewItem section={section} id={id} />
      ) : (
        <QueuePage section={section} counts={counts.data} />
      )}
    </div>
  );
}

/** `/review` opens the first queue with something waiting, else Claims. */
function FirstQueue({ counts }: { counts: ReviewCounts }) {
  const router = useRouter();
  const queue = countedQueues.find((q) => (counts[q] ?? 0) > 0) ?? 'claims';
  useEffect(() => router.replace(reviewPath(queue)), [queue, router]);
  return <ReviewLoading />;
}

function QueuePage({
  section,
  counts,
}: {
  section: ReviewSection;
  counts: ReviewCounts;
}) {
  let content: ReactNode;
  if (section === 'claims') content = <ClaimsList />;
  else if (section === 'disputes') content = <DisputesList />;
  else if (section === 'changes') content = <ChangesList />;
  else if (section === 'plutus') content = <PlutusList />;
  else if (section === 'ties') content = <TiesList />;
  else if (section === 'treasury') content = <MatchesList />;
  else if (section === 'kinds') content = <KindsList />;
  else if (section === 'entities') content = <ReviewEntitiesList />;
  else content = <Unbuilt section={section} />;
  return (
    <>
      <ReviewCrumbs section={section} />
      <div className="gap-space-6 grid min-w-0 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <QueueColumn section={section} counts={counts} />
        <section
          aria-labelledby="review-queue-title"
          className="gap-space-4 flex min-w-0 flex-col"
        >
          <h1 id="review-queue-title" className="type-title-xl">
            {sectionLabels[section]}
          </h1>
          <p className="type-body text-text-secondary max-w-3xl">
            {sectionIntros[section]}
          </p>
          {content}
        </section>
      </div>
    </>
  );
}

/** "Waiting for you": the queues with their counts, then the look-up (spec 18 section 4). */
function QueueColumn({
  section,
  counts,
}: {
  section: ReviewSection;
  counts: ReviewCounts;
}) {
  const router = useRouter();
  const count = (q: ReviewSection) =>
    isCountedQueue(q) ? (counts[q] ?? undefined) : undefined;
  const link = (q: ReviewSection) => {
    const current = q === section;
    const waiting = count(q);
    return (
      <li key={q}>
        <LocaleLink
          href={reviewPath(q)}
          aria-current={current ? 'page' : undefined}
          aria-label={queueName(q, waiting)}
          className={cx(
            'type-body text-text-primary rounded-small gap-space-2 px-space-3 py-space-2 flex min-h-10 items-center justify-between border-s-[3px] no-underline',
            current
              ? 'bg-surface-raised border-s-action-primary type-body-strong'
              : 'ui-hover:bg-state-hover border-s-transparent',
            focusRing,
          )}
        >
          <span>{sectionLabels[q]}</span>
          {waiting === undefined ? null : (
            <Badge kind={current ? 'info' : 'neutral'}>{String(waiting)}</Badge>
          )}
        </LocaleLink>
      </li>
    );
  };
  return (
    <>
      <nav
        aria-label="Review queues"
        className="lg:sticky-rail lg:-mx-space-1 lg:gap-space-2 lg:p-space-1 hidden content-start lg:flex lg:flex-col"
      >
        <h2 className="type-label text-text-secondary px-space-3">
          Waiting for you
        </h2>
        <ul className="gap-space-1 flex flex-col">{reviewQueues.map(link)}</ul>
        <hr className="border-border-subtle my-space-2" />
        <h2 className="type-label text-text-secondary px-space-3">Look up</h2>
        <ul className="gap-space-1 flex flex-col">{link('entities')}</ul>
      </nav>
      <div className="lg:hidden">
        <SelectButton
          label="Choose a queue"
          labelAboveOnMobile
          value={section}
          options={reviewSections.map((q) => ({
            value: q,
            label: queueName(q, count(q)),
          }))}
          onValueChange={(q) => {
            if (isReviewSection(q)) router.push(reviewPath(q));
          }}
        />
      </div>
    </>
  );
}

function Unbuilt({ section }: { section: ReviewSection }) {
  const copy = unbuiltSections[section];
  if (!copy) return null;
  return (
    <StatePanel headingLevel={2} title={copy.title}>
      {copy.body}
    </StatePanel>
  );
}

function ReviewItem({ section, id }: { section: ReviewSection; id: string }) {
  if (section === 'claims') return <ClaimItem id={id} />;
  if (section === 'disputes') return <DisputeItem id={id} />;
  if (section === 'changes') return <ChangesItemPage slug={id} />;
  if (section === 'plutus') return <PlutusItemPage id={id} />;
  if (section === 'ties') return <TieItemPage key={id} id={id} />;
  if (section === 'treasury') return <MatchItemPage key={id} id={id} />;
  if (section === 'kinds') return <KindItemPage key={id} id={id} />;
  // The look-up of one entity (#618), also reached from a dispute's "Change it".
  if (section === 'entities') return <ReviewEntityPage key={id} slug={id} />;
  return (
    <>
      <ReviewCrumbs section={section} item={id} />
      <h1 className="type-title-xl" translate="no">
        {id}
      </h1>
      <Unbuilt section={section} />
      <Button variant="secondary" href={reviewPath(section)}>
        Back to {sectionLabels[section]}
      </Button>
    </>
  );
}
