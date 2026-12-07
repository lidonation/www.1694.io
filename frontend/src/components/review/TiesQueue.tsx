'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { Link } from '@/components/ui/Link';
import { StatePanel } from '@/components/ui/StatePanel';
import { tieWrites } from '@/lib/tieWrites';
import { longDate, shortDate, type Writes } from '@/lib/reviewCopy';
import {
  listTies,
  readTie,
  decideTie,
  type ReviewTie,
} from '@/services/requests/actionTies';
import {
  ReviewError,
  reviewConflict,
  reviewNotFound,
} from '@/services/requests/reviewer';
import { reviewPath } from '@/lib/reviewRoutes';
import {
  ItemLoadFailed,
  ReviewCrumbs,
  ReviewLoading,
  useReviewTitle,
} from './ReviewChrome';
import {
  DecisionPanel,
  Facts,
  FieldNotice,
  ItemLayout,
  ReadingSection,
  ReasonField,
  type Notice,
} from './ReviewParts';
import { QueueList } from './QueueTable';
import { reviewKey, useReviewRefresh, useReviewSession } from './useReview';

const tieTitle = (item: ReviewTie) => `Tie an action: ${item.entity.name}`;
const reasonId = 'review-tie-reason';
const missingReason = 'Write why you refuse. The manager reads it.';
type TieChoice = 'tie' | 'refuse';

export function TiesList() {
  return (
    <QueueList
      queue="ties"
      load={async (_page, signal) => ({
        data: await listTies(signal),
        next: false,
      })}
      caption="Ties, oldest first"
      getRowKey={(item) => item.id}
      href={(item) => reviewPath('ties', item.id)}
      title={(item) => <span translate="no">{item.entity.name}</span>}
      columns={[
        { key: 'entity', header: 'Entity', cell: () => null },
        {
          key: 'action',
          header: 'Action',
          cell: (item) => (
            <span translate="no">{item.action.title ?? item.action.id}</span>
          ),
        },
        {
          key: 'sent',
          header: 'Sent',
          cell: (item) => shortDate(item.submittedAt),
        },
        { key: 'state', header: 'State', cell: () => 'Waiting' },
      ]}
    />
  );
}

export function TieItemPage({ id }: { id: string }) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const query = useQuery({
    queryKey: reviewKey(identity, 'ties', id),
    queryFn: ({ signal }) => readTie(id, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  useReviewTitle(query.data ? tieTitle(query.data) : null);
  if (query.isPending) return <ReviewLoading />;
  if (!query.data) {
    // Only an allow-listed reviewer reaches an item, so a 404 here is an item
    // that left the queue: decided, or never there.
    const gone =
      query.error instanceof ReviewError && query.error.status === 404;
    if (!gone && reviewNotFound(query.error))
      return <SiteNotFound pathname={pathname} />;
    if (!gone)
      return (
        <ItemLoadFailed
          section="ties"
          crumb="Tie an action"
          title="We could not load this tie request"
          onRetry={() => void query.refetch()}
        />
      );
    return (
      <>
        <ReviewCrumbs section="ties" item="Tie an action" />
        <StatePanel
          headingLevel={1}
          title="This tie request is no longer waiting"
          actions={[
            {
              variant: 'secondary',
              href: reviewPath('ties'),
              children: 'Back to the queue',
            },
          ]}
        >
          It was decided, or it is not in the queue. Only a tied action appears
          in the public Record.
        </StatePanel>
      </>
    );
  }
  return <TiePage item={query.data} />;
}

type Saved = { choice: TieChoice; writes: Writes; on: Date };
const waitingState = { kind: 'info', label: 'Waiting' } as const;
const decidedStates = {
  tie: { kind: 'success', label: 'Tied' },
  refuse: { kind: 'neutral', label: 'Refused' },
} as const;

function TiePage({ item }: { item: ReviewTie }) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const refresh = useReviewRefresh();
  const [choice, setChoice] = useState<'' | TieChoice>('');
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pageNotice, setPageNotice] = useState<Notice | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [stale, setStale] = useState(false);
  const [denied, setDenied] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);
  const pageNoticeRef = useRef<HTMLDivElement>(null);
  useEffect(() => noticeRef.current?.focus(), [notice]);
  useEffect(() => pageNoticeRef.current?.focus(), [pageNotice]);
  const next = useQuery({
    queryKey: reviewKey(identity, 'ties', 'next', item.id),
    queryFn: ({ signal }) => listTies(signal),
    enabled: Boolean(saved),
    retry: false,
    select: (list) => list.find((other) => other.id !== item.id) ?? null,
  });
  if (denied) return <SiteNotFound pathname={pathname} />;
  const title = tieTitle(item);
  const state = saved ? decidedStates[saved.choice] : waitingState;
  const writes = choice ? tieWrites(item, choice, reason, new Date()) : null;

  async function save() {
    if (pending || stale) return;
    if (!choice)
      return setNotice({
        kind: 'danger',
        title: 'Choose a decision',
        body: 'Tie the action or refuse it before you save. Nothing was sent.',
      });
    if (choice === 'refuse' && !reason.trim()) {
      setMissing(true);
      return setNotice({
        kind: 'danger',
        title: 'Write a reason first',
        body: <FieldNotice body={missingReason} fieldId={reasonId} />,
      });
    }
    const on = new Date();
    setPending(true);
    setNotice(null);
    try {
      await decideTie(
        item.id,
        choice === 'tie'
          ? { decision: 'tie' }
          : { decision: 'refuse', reason: reason.trim() },
      );
    } catch (error) {
      setPending(false);
      if (
        reviewConflict(error) ||
        (error instanceof ReviewError && error.status === 404)
      ) {
        setStale(true);
        return setNotice({
          kind: 'warning',
          title: 'This request is already decided',
          body: 'Someone else decided it. Nothing you wrote was sent. Go back to the queue to see what is still waiting.',
        });
      }
      if (reviewNotFound(error)) return setDenied(true);
      return setNotice({
        kind: 'danger',
        title: 'Your decision was not saved',
        body: 'Nothing changed and nobody was told. Your choice and your words are kept here. Try again.',
      });
    }
    setPending(false);
    setSaved({ choice, writes: tieWrites(item, choice, reason, on), on });
    setPageNotice(
      choice === 'tie'
        ? {
            kind: 'success',
            title: 'Action tied',
            body: `${item.entity.name} lists the action now, its page names ${item.entity.name}, and the Record shows the tie. The manager was told.`,
          }
        : {
            kind: 'success',
            title: 'Action refused',
            body: 'Nothing was published. The manager is told your reason.',
          },
    );
    void refresh();
  }

  const nextItem = next.data;
  const panel = saved ? (
    <DecisionPanel
      title="Decision"
      state={state}
      stateLine={`${decidedStates[saved.choice].label} by you, ${longDate(saved.on)}`}
      writes={saved.writes}
      footer={
        nextItem ? (
          <Link href={reviewPath('ties', nextItem.id)}>
            {`Next tie: ${nextItem.entity.name}`}
          </Link>
        ) : (
          <Link href={reviewPath('ties')}>Back to the queue</Link>
        )
      }
    />
  ) : (
    <DecisionPanel
      title="Your decision"
      notice={notice}
      noticeRef={noticeRef}
      state={state}
      choices={{
        legend: 'Your decision',
        value: choice,
        disabled: pending,
        onChange: (value) => {
          setChoice(value as TieChoice);
          if (!stale) setNotice(null);
        },
        options: [
          {
            value: 'tie',
            label: `Tie the action to ${item.entity.name}`,
            description:
              'It is listed on the profile, and the action page names the entity.',
          },
          {
            value: 'refuse',
            label: 'Refuse',
            description: 'Nothing is published.',
          },
        ],
      }}
      writes={writes}
      save={{
        label: 'Save decision',
        pending,
        disabled: stale,
        onSave: () => void save(),
        cancelHref: reviewPath('ties'),
      }}
      footer={
        stale ? <Link href={reviewPath('ties')}>Back to the queue</Link> : null
      }
    >
      <ReasonField
        id={reasonId}
        label="Reason, if you refuse (the manager reads it)"
        value={reason}
        limit={5000}
        disabled={pending}
        error={missing ? missingReason : undefined}
        onChange={(value) => {
          setReason(value);
          setMissing(false);
        }}
      />
    </DecisionPanel>
  );

  const { action, chain } = item;
  return (
    <>
      <ReviewCrumbs section="ties" item={item.entity.name} />
      <ItemLayout
        title={title}
        state={state}
        meta={`${item.entity.name} · Sent ${longDate(item.submittedAt)}`}
        notice={pageNotice}
        noticeRef={pageNoticeRef}
        reading={
          <>
            <ReadingSection title="The action">
              <Facts
                rows={[
                  [
                    'Title',
                    <span key="t" translate="no">
                      {action.title || action.id}
                    </span>,
                  ],
                  [
                    'Action',
                    <span key="a" translate="no">
                      {action.id}
                    </span>,
                  ],
                  ['Kind', action.kind || 'Not given'],
                  [
                    'Submitted',
                    action.submittedAt
                      ? longDate(action.submittedAt)
                      : 'Not given',
                  ],
                  [
                    'Authors in its metadata',
                    action.authors.length ? (
                      <span key="authors" translate="no">
                        {action.authors.join(', ')}
                      </span>
                    ) : (
                      'Not given'
                    ),
                  ],
                  [
                    'Tied today to',
                    action.tiedEntities.length ? (
                      <span key="entities" className="flex flex-col gap-1">
                        {action.tiedEntities.map((entity) =>
                          entity.slug ? (
                            <Link
                              key={entity.id}
                              href={reviewPath('entities', entity.slug)}
                            >
                              <span translate="no">{entity.name}</span>
                            </Link>
                          ) : (
                            <span key={entity.id} translate="no">
                              {entity.name}
                            </span>
                          ),
                        )}
                      </span>
                    ) : (
                      'No entity'
                    ),
                  ],
                ]}
              />
            </ReadingSection>
            <ReadingSection title="What the manager says">
              <p className="type-body whitespace-pre-wrap" translate="no">
                {item.statement}
              </p>
              <h3 className="type-label">Their evidence</h3>
              {item.evidenceUrl ? (
                <Link href={item.evidenceUrl} external>
                  <span translate="no">{item.evidenceUrl}</span>
                </Link>
              ) : (
                <p className="type-body">No evidence link given.</p>
              )}
            </ReadingSection>
            <ReadingSection title="What the chain shows">
              <p className="type-body">
                {chain.returnAddress ? (
                  <>
                    The deposit returns to{' '}
                    <span translate="no">{chain.returnAddress}</span>
                    {chain.linkInForce ? (
                      <>
                        , a link in force on{' '}
                        <span translate="no">{item.entity.name}</span>.
                      </>
                    ) : (
                      <>
                        , not a link in force on{' '}
                        <span translate="no">{item.entity.name}</span>.
                      </>
                    )}
                  </>
                ) : (
                  'The indexed action gives no deposit return address.'
                )}
              </p>
              <p className="type-body-small text-text-secondary">
                A linked return address shows who gets the deposit back, not who
                wrote the action.
              </p>
            </ReadingSection>
          </>
        }
        panel={panel}
      />
    </>
  );
}
