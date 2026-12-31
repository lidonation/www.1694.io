'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { Radio, RadioGroup, RadioIndicator } from '@ui-sdk/react/radio';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { Modal } from '@/components/ui/Modal';
import { cx, focusRing } from '@/components/ui/classes';
import { entityPath } from '@/lib/entityRoutes';
import { kindLabel, longDate } from '@/lib/reviewCopy';
import { reviewEntityMergePath, reviewPath } from '@/lib/reviewRoutes';
import { readReviewEntity } from '@/services/requests/reviewEntities';
import {
  compareReviewEntities,
  mergeReviewEntities,
  type MergeBlocker,
  type MergeComparison,
  type MergeEntry,
  type MergeResult,
} from '@/services/requests/reviewEntityMerge';
import { reviewConflict, reviewNotFound } from '@/services/requests/reviewer';
import {
  ItemLoadFailed,
  ReviewCrumbs,
  ReviewLoading,
  useReviewTitle,
} from './ReviewChrome';
import {
  actionHref,
  publicEntityCache,
  ReviewEntitiesList,
} from './ReviewEntities';
import { NoticeBox, WhatThisWrites } from './ReviewParts';
import { reviewKey, useReviewSession } from './useReview';

const quantity = (n: number, label: string) =>
  `${n} ${label}${n === 1 ? '' : 's'}`;
const grid = 'grid min-w-0 gap-space-4 md:grid-cols-2';

export function ReviewEntityMerge({
  slug,
  other,
}: {
  slug: string;
  other?: string;
}) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const source = useQuery({
    queryKey: reviewKey(identity, 'entity', slug),
    queryFn: ({ signal }) => readReviewEntity(slug, signal),
    enabled: !other,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const comparison = useQuery({
    queryKey: reviewKey(identity, 'merge', slug, other),
    queryFn: other
      ? ({ signal }) => compareReviewEntities(slug, other, signal)
      : skipToken,
    refetchOnReconnect: false,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  const query = other ? comparison : source;
  useReviewTitle('Merge two entries');
  if (reviewNotFound(query.error)) return <SiteNotFound pathname={pathname} />;
  if (query.isPending || (other && comparison.isFetching))
    return <ReviewLoading />;
  if (query.isError)
    return (
      <>
        <ItemLoadFailed
          section="entities"
          crumb="Merge entries"
          title={
            reviewConflict(query.error)
              ? 'An entry was already merged'
              : 'We could not load the entries'
          }
          onRetry={() => void query.refetch()}
        />
        <Link href={reviewEntityMergePath(slug)}>Choose another entry</Link>
      </>
    );
  const back = reviewPath('entities', slug);
  return (
    <>
      <ReviewCrumbs section="entities" item="Merge entries" />
      <header className="gap-space-2 flex flex-col">
        <h1 className="type-title-xl">Merge two entries</h1>
        <p>
          For one organisation listed twice. One entry stays; the other’s
          address redirects to it, and everything tied to it moves.
        </p>
      </header>
      {other && comparison.data ? (
        <MergeChoice
          comparison={comparison.data}
          back={back}
          picker={reviewEntityMergePath(slug)}
          onCompareAgain={() => void comparison.refetch()}
        />
      ) : source.data ? (
        <>
          <h2 className="type-title-sm">Choose another entry</h2>
          <p>
            Find the entry to compare with{' '}
            <strong translate="no">{source.data.entity.name}</strong>.
          </p>
          <ReviewEntitiesList mergeFrom={slug} />
          <div>
            <Button href={back} variant="secondary">
              Cancel
            </Button>
          </div>
        </>
      ) : null}
    </>
  );
}

function MergeChoice({
  comparison,
  back,
  picker,
  onCompareAgain,
}: {
  comparison: MergeComparison;
  back: string;
  picker: string;
  onCompareAgain: () => void;
}) {
  const { identity } = useReviewSession();
  const client = useQueryClient();
  const [selected, setSelected] = useState(comparison.proposedToStay);
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<MergeResult | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const [first, second] = comparison.entries;
  const [stays, goes] =
    first.entity.slug === selected ? [first, second] : [second, first];
  useEffect(() => {
    if (result) notice.current?.focus();
  }, [result]);
  const onMerged = (merged: MergeResult) => {
    setResult(merged);
    setOpen(false);
    void client.invalidateQueries({
      predicate: ({ queryKey: [root, account, section] }) =>
        (root === 'review' && account === identity && section !== 'merge') ||
        publicEntityCache(root),
    });
  };
  const boxes = [first, second].map((entry) => {
    const keep = entry.entity.slug === selected;
    const name = (
      <span translate="no">
        {keep ? 'Stays: ' : 'Goes: '}
        {entry.entity.name}
      </span>
    );
    return (
      <article
        key={entry.entity.id}
        className={cx(
          'border-border-subtle bg-surface-raised rounded-medium gap-space-2 p-space-5 flex min-w-0 flex-col border wrap-anywhere',
          keep && 'border-action-primary',
        )}
      >
        {result ? (
          <h2 className="type-body-strong">{name}</h2>
        ) : (
          <label className="type-body-strong gap-space-3 flex min-h-11 cursor-pointer items-center">
            <Radio
              value={entry.entity.slug}
              className={cx(
                'border-border-control bg-surface-raised data-checked:border-action-primary rounded-pill flex size-5 shrink-0 items-center justify-center border',
                focusRing,
              )}
            >
              <RadioIndicator className="bg-action-primary rounded-pill size-2.5" />
            </Radio>
            {name}
          </label>
        )}
        <EntryFacts entry={entry} />
      </article>
    );
  });
  return (
    <>
      {result ? (
        <NoticeBox
          ref={notice}
          notice={{
            kind: 'success',
            title: 'Entries merged',
            body: (
              <>
                <span translate="no">{result.merged.name}</span> now redirects
                to <span translate="no">{result.into.name}</span>. Both Records
                are kept and joined.
              </>
            ),
          }}
        />
      ) : null}
      {result ? (
        <div className={grid}>{boxes}</div>
      ) : (
        <fieldset className="min-w-0">
          <legend className="type-label pb-space-2">Which entry stays?</legend>
          <RadioGroup
            aria-label="Which entry stays?"
            value={selected}
            onValueChange={(slug) => {
              if (slug === first.entity.slug || slug === second.entity.slug)
                setSelected(slug);
            }}
            className={grid}
          >
            {boxes}
          </RadioGroup>
        </fieldset>
      )}
      <section aria-label="What happens" className="gap-space-3 flex flex-col">
        <h2 className="type-title-sm">What happens</h2>
        <ul className="gap-space-2 ps-space-5 flex list-disc flex-col">
          <li>
            <span translate="no">{entityPath(goes.entity.slug)}</span> redirects
            to <span translate="no">{entityPath(stays.entity.slug)}</span> for
            good.
          </li>
          <li>
            Its governance actions, proposals and groups are tied to{' '}
            <span translate="no">{stays.entity.name}</span>.
          </li>
          <li>
            Both Records are kept and joined, by date. An entry “Merged with{' '}
            {goes.entity.name}” is added.
          </li>
          <li>
            Managers, links and claims of the entry that goes move to the one
            that stays. A claim waiting on it moves too, and keeps its place in
            the queue.
          </li>
        </ul>
      </section>
      {result ? (
        <div>
          <Link href={reviewPath('entities', result.into.slug)}>
            Open <span translate="no">{result.into.name}</span>
          </Link>
        </div>
      ) : (
        <>
          {comparison.blockers.length > 0 && (
            <Blockers blockers={comparison.blockers} />
          )}
          <div className="gap-space-3 flex flex-wrap">
            <Button
              ref={trigger}
              disabled={comparison.blockers.length > 0}
              onClick={() => setOpen(true)}
            >
              Merge the entries…
            </Button>
            <Button variant="secondary" href={back}>
              Cancel
            </Button>
            <Button variant="secondary" href={picker}>
              Choose another entry
            </Button>
          </div>
        </>
      )}
      {open && (
        <ConfirmMerge
          stays={stays}
          goes={goes}
          finalFocus={() => trigger.current}
          onClose={() => setOpen(false)}
          onMerged={onMerged}
          onCompareAgain={() => {
            setOpen(false);
            onCompareAgain();
          }}
        />
      )}
    </>
  );
}

function EntryFacts({ entry }: { entry: MergeEntry }) {
  const { entity, created, actions, proposals, linksInForce } = entry;
  return (
    <>
      <span className="type-body-small" translate="no">
        <Link href={entityPath(entity.slug)}>{entityPath(entity.slug)}</Link>
      </span>
      <p>
        {kindLabel(entity.kind)} · Created{' '}
        <time dateTime={created.at}>{longDate(created.at)}</time> · {created.by}
      </p>
      <p className="type-body-small text-text-secondary">{created.change}</p>
      <p>
        {entry.status === 'unclaimed'
          ? 'Not claimed'
          : `Claimed: ${quantity(entity.managers, 'manager')}`}
      </p>
      <p>
        {quantity(actions.length, 'governance action')},{' '}
        {quantity(proposals.length, 'proposal')}
      </p>
      {(actions.length > 0 || proposals.length > 0) && (
        <ul
          aria-label="Actions and proposals"
          className="type-body-small ps-space-5 list-disc"
        >
          {actions.map((action) => (
            <li key={action.ref}>
              <Link href={actionHref(action.id)}>
                <span translate="no">{action.title || action.id}</span>
              </Link>
            </li>
          ))}
          {proposals.map((proposal) => (
            <li key={`${proposal.source}:${proposal.id}`}>
              <span translate="no">{proposal.title || proposal.id}</span> ·{' '}
              {proposal.source}
            </li>
          ))}
        </ul>
      )}
      <p>
        {linksInForce.length
          ? `${quantity(linksInForce.length, 'link')} in force`
          : 'No link'}
      </p>
      {linksInForce.length > 0 && (
        <ul
          aria-label="Links in force"
          className="type-body-small ps-space-5 list-disc"
        >
          {linksInForce.map((link) => (
            <li key={link.id}>
              <span translate="no">{link.stakeAddress}</span> ·{' '}
              {link.state === 'linked' ? 'Linked' : 'Last confirmed'}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Blockers({ blockers }: { blockers: MergeBlocker[] }) {
  const labels = {
    wallet_links: 'Both entries have a wallet link in force for this action',
    tie_requests: 'Both entries have an open tie request for this action',
    work_requests: 'Both entries have an open request about this work',
    untied_action: 'One entry ties this action and the other untied it',
  };
  return (
    <>
      <Alert kind="warning" title="Settle these before merging">
        These entries cannot be merged until the following conflicts are
        resolved.
      </Alert>
      <ul className="ps-space-5 list-disc">
        {blockers.map((blocker) => {
          if (blocker.kind === 'claims')
            return (
              <li key={`claims:${blocker.claimIds.join(':')}`}>
                An account has a waiting claim on one entry and a waiting or
                approved claim on the other.
              </li>
            );
          const subject =
            blocker.kind === 'work_requests' ? blocker.work : blocker.actionRef;
          return (
            <li key={`${blocker.kind}:${blocker.network}:${subject}`}>
              {labels[blocker.kind]}: <span translate="no">{subject}</span> (
              {blocker.network}).
            </li>
          );
        })}
      </ul>
    </>
  );
}

const failures = {
  conflict:
    'The entries changed or need a decision before they can be merged. Compare them again before retrying.',
  gone: 'The entries are no longer available to merge. Check the entries and your review access.',
  unknown: 'Your choice is kept. Check the entries before trying again.',
};

function ConfirmMerge({
  stays,
  goes,
  finalFocus,
  onClose,
  onMerged,
  onCompareAgain,
}: {
  stays: MergeEntry;
  goes: MergeEntry;
  finalFocus: () => HTMLElement | null;
  onClose: () => void;
  onMerged: (result: MergeResult) => void;
  /** After a 409 the comparison is stale: read it again (new blockers, or an entry already merged). */
  onCompareAgain: () => void;
}) {
  const active = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<keyof typeof failures | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const keep = stays.entity;
  const remove = goes.entity;
  const submit = async () => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setFailure(null);
    try {
      onMerged(
        await mergeReviewEntities(remove.slug, keep.slug, controller.signal),
      );
    } catch (error) {
      if (controller.signal.aborted) return;
      if (reviewConflict(error)) setFailure('conflict');
      else if (reviewNotFound(error)) setFailure('gone');
      else setFailure('unknown');
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  };
  return (
    <Modal
      open
      onOpenChange={(value) => {
        if (!value && !active.current) onClose();
      }}
      title={`Merge ${remove.name} into ${keep.name}?`}
      focusTitle
      finalFocus={finalFocus}
      size="preferences"
      largeTargets
      dismissible={!pending}
      hideCloseButton={pending}
      actions={
        <>
          <Button
            disabled={Boolean(failure)}
            pending={pending}
            pendingLabel="Merging…"
            onClick={() => void submit()}
          >
            Merge entries
          </Button>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Keep both entries
          </Button>
        </>
      }
    >
      <div className="gap-space-4 py-space-2 flex flex-col wrap-anywhere">
        <p>
          <span translate="no">{remove.name}</span> goes; its address redirects
          to <span translate="no">{keep.name}</span>.{' '}
          <strong>This cannot be undone here.</strong>
        </p>
        {failure && (
          <Alert kind="danger" title="The merge was not confirmed">
            {failures[failure]}
          </Alert>
        )}
        {failure === 'conflict' && (
          <div>
            <Button variant="secondary" onClick={onCompareAgain}>
              Compare again
            </Button>
          </div>
        )}
        <WhatThisWrites
          writes={{
            record: [
              `“Merged with ${remove.name}: the same organisation was listed twice” · By Lido Nation`,
            ],
            recordNote: 'Both Records are kept and joined, by date.',
            told: [
              {
                who: 'Each manager of either entry',
                words: `“${remove.name} was merged into ${keep.name} on ${longDate(new Date())}.”`,
              },
            ],
          }}
        />
      </div>
    </Modal>
  );
}
