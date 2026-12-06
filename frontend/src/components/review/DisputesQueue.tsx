'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { StatePanel } from '@/components/ui/StatePanel';
import {
  disputeSubjects,
  disputeWrites,
  emptyQueues,
  loadFailed,
  longDate,
  shortDate,
  type Writes,
} from '@/lib/reviewCopy';
import {
  closeDispute,
  disputeText,
  listDisputes,
  readDispute,
  reviewConflict,
  reviewNotFound,
  type Dispute,
} from '@/services/requests/reviewer';
import {
  ListStates,
  ReviewCrumbs,
  ReviewLoading,
  useReviewTitle,
} from './ReviewChrome';
import {
  DecisionPanel,
  EntityFacts,
  Facts,
  FieldNotice,
  ItemLayout,
  ReadingSection,
  ReasonField,
  type Notice,
} from './ReviewParts';
import { Pages, QueueTable } from './QueueTable';
import { reviewKey, useReviewRefresh, useReviewSession } from './useReview';

const disputeTitle = (dispute: Dispute) =>
  `Dispute about ${dispute.entity.name}`;
const wordsId = 'review-dispute-words';

export function DisputesList() {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: reviewKey(identity, 'disputes', page),
    queryFn: ({ signal }) => listDisputes(page, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (reviewNotFound(query.error)) return <SiteNotFound pathname={pathname} />;
  return (
    <ListStates
      loading={query.isPending}
      failed={query.isError}
      onRetry={() => void query.refetch()}
      failedCopy={loadFailed('disputes')}
    >
      {query.data && !query.data.data.length && page === 1 ? (
        <StatePanel headingLevel={2} title={emptyQueues.disputes.title}>
          {emptyQueues.disputes.body}
        </StatePanel>
      ) : (
        <>
          <QueueTable
            caption="Disputes, oldest first"
            rows={query.data?.data ?? []}
            getRowKey={(dispute) => dispute.reference}
            href={(dispute) => `/review/disputes/${dispute.reference}`}
            title={(dispute) => disputeSubjects[dispute.subject]}
            columns={[
              { key: 'about', header: 'About', cell: () => null },
              {
                key: 'entity',
                header: 'Entity',
                cell: (dispute) => (
                  <span translate="no">{dispute.entity.name}</span>
                ),
              },
              {
                key: 'by',
                header: 'Raised by',
                cell: (dispute) => (
                  <span translate="no">{disputeText(dispute.email)}</span>
                ),
              },
              {
                key: 'sent',
                header: 'Sent',
                cell: (dispute) => shortDate(dispute.submittedAt),
              },
              {
                key: 'state',
                header: 'State',
                cell: (dispute) =>
                  dispute.state === 'open' ? 'New' : 'Closed',
              },
            ]}
          />
          <Pages
            page={page}
            next={Boolean(query.data?.next)}
            onPage={setPage}
          />
        </>
      )}
    </ListStates>
  );
}

export function DisputeItem({ id }: { id: string }) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const query = useQuery({
    queryKey: reviewKey(identity, 'dispute', id),
    queryFn: ({ signal }) => readDispute(id, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  useReviewTitle(query.data ? disputeTitle(query.data) : null);
  if (reviewNotFound(query.error)) return <SiteNotFound pathname={pathname} />;
  if (query.isPending) return <ReviewLoading />;
  if (!query.data)
    return (
      <>
        <ReviewCrumbs section="disputes" item="Dispute" />
        <StatePanel
          headingLevel={1}
          title="We could not load this dispute"
          actions={[
            {
              variant: 'secondary',
              onClick: () => void query.refetch(),
              children: 'Try again',
            },
          ]}
        >
          Nothing was changed. Try again; if it keeps failing, the service may
          be down.
        </StatePanel>
      </>
    );
  return (
    <DisputePage
      dispute={query.data}
      reload={async () => {
        await query.refetch({ throwOnError: true });
      }}
    />
  );
}

type Saved = { changed: boolean; writes: Writes; on: Date };

function DisputePage({
  dispute,
  reload,
}: {
  dispute: Dispute;
  reload: () => Promise<void>;
}) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const refresh = useReviewRefresh();
  const [choice, setChoice] = useState<'' | 'changed' | 'unchanged'>('');
  const [words, setWords] = useState('');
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
  // A saved decision stands even if reading the dispute back failed.
  const closed = Boolean(saved) || dispute.state === 'closed';
  const next = useQuery({
    queryKey: reviewKey(identity, 'disputes', 'next', dispute.reference),
    queryFn: ({ signal }) => listDisputes(1, signal),
    enabled: closed,
    retry: false,
    select: (list) =>
      list.data.find((other) => other.reference !== dispute.reference) ?? null,
  });
  if (denied) return <SiteNotFound pathname={pathname} />;
  const { entity } = dispute;
  const writes = choice
    ? disputeWrites(dispute, choice === 'changed', words, new Date())
    : null;
  const state = closed
    ? { kind: 'neutral' as const, label: 'Closed' }
    : { kind: 'info' as const, label: 'New' };

  async function save() {
    if (pending || stale) return;
    if (!choice)
      return setNotice({
        kind: 'danger',
        title: 'Choose a decision',
        body: 'Close it with a change or with no change before you save. Nothing was sent.',
      });
    if (!words.trim()) {
      setMissing(true);
      return setNotice({
        kind: 'danger',
        title: 'Write a reason first',
        body: (
          <FieldNotice
            body="Write what you changed, or why nothing changes. The person who raised the dispute reads it."
            fieldId={wordsId}
          />
        ),
      });
    }
    const changed = choice === 'changed';
    const on = new Date();
    setPending(true);
    setNotice(null);
    try {
      await closeDispute(dispute.reference, { changed, words });
    } catch (error) {
      setPending(false);
      if (reviewNotFound(error)) return setDenied(true);
      if (reviewConflict(error)) {
        setStale(true);
        return setNotice({
          kind: 'warning',
          title: 'This dispute is already closed',
          body: 'Someone else closed it. Nothing you wrote was sent. Reload to see how it was closed.',
        });
      }
      return setNotice({
        kind: 'danger',
        title: 'Your decision was not saved',
        body: 'Nothing changed and nobody was told. Your choice and your words are kept here. Try again.',
      });
    }
    setPending(false);
    setSaved({
      changed,
      writes: disputeWrites(dispute, changed, words, on),
      on,
    });
    setPageNotice({
      kind: 'success',
      title: 'Dispute closed',
      body: `${disputeText(dispute.email)} was sent your words. The dispute is not shown anywhere public.`,
    });
    void refresh();
    try {
      await reload();
    } catch (error) {
      if (reviewNotFound(error)) setDenied(true);
    }
  }

  const nextDispute = next.data;
  const panel = closed ? (
    <DecisionPanel
      title="Decision"
      state={state}
      stateLine={`${
        (saved?.changed ?? dispute.changed) === null
          ? 'Closed'
          : (saved?.changed ?? dispute.changed)
            ? 'Closed with a change'
            : 'Closed with no change'
      }${saved ? ' by you' : ''}, ${longDate(dispute.closedAt ?? saved?.on ?? new Date())}`}
      intro={
        !saved && dispute.outcome ? (
          <p className="whitespace-pre-wrap">
            The words they were sent: “{disputeText(dispute.outcome)}”
          </p>
        ) : undefined
      }
      writes={saved ? saved.writes : undefined}
      footer={
        nextDispute ? (
          <Link href={`/review/disputes/${nextDispute.reference}`}>
            {`Next dispute: ${disputeSubjects[nextDispute.subject]}`}
          </Link>
        ) : (
          <Link href="/review/disputes">Back to the queue</Link>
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
          setChoice(value as 'changed' | 'unchanged');
          if (!stale) setNotice(null);
        },
        options: [
          {
            value: 'changed',
            label: 'Closed with a change',
            description: 'Say what you changed.',
          },
          {
            value: 'unchanged',
            label: 'Closed with no change',
            description: 'Say why nothing changes.',
          },
        ],
      }}
      writes={writes}
      save={{
        label: 'Save decision',
        pending,
        disabled: stale,
        onSave: () => void save(),
        cancelHref: '/review/disputes',
      }}
      footer={
        stale ? (
          <Button
            variant="secondary"
            onClick={() => {
              setStale(false);
              setNotice(null);
              void reload();
            }}
          >
            Reload
          </Button>
        ) : null
      }
    >
      <ReasonField
        id={wordsId}
        label="What you changed, or why not (the person who raised it reads it)"
        value={words}
        limit={10000}
        disabled={pending}
        error={
          missing
            ? 'Write what you changed, or why nothing changes. The person who raised the dispute reads it.'
            : undefined
        }
        onChange={(value) => {
          setWords(value);
          setMissing(false);
        }}
      />
    </DecisionPanel>
  );

  return (
    <>
      <ReviewCrumbs section="disputes" item={disputeTitle(dispute)} />
      <ItemLayout
        title={disputeTitle(dispute)}
        state={state}
        meta={`Sent ${longDate(dispute.submittedAt)} · ${entity.name}`}
        notice={pageNotice}
        noticeRef={pageNoticeRef}
        reading={
          <>
            <ReadingSection title="The dispute">
              <Facts
                rows={[
                  ['What it is about', disputeSubjects[dispute.subject]],
                  [
                    'What is wrong, and how to check it',
                    <span key="t" translate="no">
                      {disputeText(dispute.text)}
                    </span>,
                  ],
                  [
                    'Where to reach them',
                    <span key="e" className="flex flex-col gap-1">
                      <span translate="no">{disputeText(dispute.email)}</span>
                      <span className="type-body-small text-text-secondary">
                        {dispute.account
                          ? `Signed in with ${disputeText(dispute.account)}. We write only to this address.`
                          : 'Not signed in. A dispute needs no account; we write only to this address.'}
                      </span>
                    </span>,
                  ],
                ]}
              />
            </ReadingSection>
            <EntityFacts entity={entity} />
            <ReadingSection title="Change it">
              <p className="type-body">
                Closing a dispute changes nothing by itself. Revoke the link,
                remove a manager or untie an action where it lives:
              </p>
              <Link href={`/review/entities/${entity.slug}`}>
                {`Open ${entity.name} in Entities`}
              </Link>
            </ReadingSection>
          </>
        }
        panel={panel}
      />
    </>
  );
}
