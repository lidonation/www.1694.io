'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { Link } from '@/components/ui/Link';
import { StatePanel } from '@/components/ui/StatePanel';
import { metadataText } from '@/lib/entityWalletLinks';
import {
  blockLine,
  longDate,
  plutusChecks,
  plutusWrites,
  scriptLine,
  shortDate,
  shortStake,
  type PlutusChoice,
  type Writes,
} from '@/lib/reviewCopy';
import {
  decidePlutus,
  listPlutus,
  readPlutus,
  ReviewError,
  reviewConflict,
  reviewNotFound,
  type PlutusItem,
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

const plutusTitle = (item: PlutusItem) => `Plutus script: ${item.entity.name}`;
const reasonId = 'review-plutus-reason';
const missingReason =
  'Write why you refuse. The manager reads it on Linked wallets.';
const code =
  'rounded-medium border-border-subtle bg-surface-sunken p-space-3 w-full min-w-0 border font-mono wrap-anywhere whitespace-pre-wrap select-text';

/** Spec 18 section 5.4: oldest first, at most 100, as the API lists them. */
export function PlutusList() {
  return (
    <QueueList
      queue="plutus"
      load={async (_page, signal) => ({
        data: await listPlutus(signal),
        next: false,
      })}
      caption="Plutus scripts, oldest first"
      getRowKey={(item) => item.id}
      href={(item) => reviewPath('plutus', item.id)}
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
          key: 'address',
          header: 'Return address',
          cell: (item) => (
            <span translate="no">{shortStake(item.action.stakeAddress)}</span>
          ),
        },
        {
          key: 'sent',
          header: 'Sent',
          cell: (item) => shortDate(item.foundAt),
        },
        { key: 'state', header: 'State', cell: () => 'Waiting' },
      ]}
    />
  );
}

export function PlutusItemPage({ id }: { id: string }) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const query = useQuery({
    queryKey: reviewKey(identity, 'plutus', id),
    queryFn: ({ signal }) => readPlutus(id, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  useReviewTitle(query.data ? plutusTitle(query.data) : null);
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
          section="plutus"
          crumb="Plutus script"
          title="We could not load this script"
          onRetry={() => void query.refetch()}
        />
      );
    return (
      <>
        <ReviewCrumbs section="plutus" item="Plutus script" />
        <StatePanel
          headingLevel={1}
          title="This script is no longer waiting"
          actions={[
            {
              variant: 'secondary',
              href: reviewPath('plutus'),
              children: 'Back to the queue',
            },
          ]}
        >
          It was decided, or it is not in the queue. A decided link is on the
          entity’s Linked wallets and, once published, in its Record.
        </StatePanel>
      </>
    );
  }
  return <PlutusPage item={query.data} />;
}

type Saved = { choice: PlutusChoice; writes: Writes; on: Date };
const waitingState = { kind: 'info', label: 'Waiting' } as const;
const decidedStates = {
  publish: { kind: 'success', label: 'Published' },
  refuse: { kind: 'neutral', label: 'Refused' },
} as const;

function PlutusPage({ item }: { item: PlutusItem }) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const refresh = useReviewRefresh();
  const [choice, setChoice] = useState<'' | PlutusChoice>('');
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
    queryKey: reviewKey(identity, 'plutus', 'next', item.id),
    queryFn: ({ signal }) => listPlutus(signal),
    enabled: Boolean(saved),
    retry: false,
    select: (list) => list.find((other) => other.id !== item.id) ?? null,
  });
  if (denied) return <SiteNotFound pathname={pathname} />;
  const title = plutusTitle(item);
  const state = saved ? decidedStates[saved.choice] : waitingState;
  const writes = choice ? plutusWrites(item, choice, reason, new Date()) : null;

  async function save() {
    if (pending || stale) return;
    if (!choice)
      return setNotice({
        kind: 'danger',
        title: 'Choose a decision',
        body: 'Publish the link or refuse it before you save. Nothing was sent.',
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
      await decidePlutus(
        item.id,
        choice === 'publish'
          ? { decision: 'publish' }
          : { decision: 'refuse', reason: reason.trim() },
      );
    } catch (error) {
      setPending(false);
      if (reviewConflict(error)) {
        setStale(true);
        return setNotice({
          kind: 'warning',
          title: 'This link is already decided',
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
    setSaved({ choice, writes: plutusWrites(item, choice, reason, on), on });
    setPageNotice(
      choice === 'publish'
        ? {
            kind: 'success',
            title: 'Link published',
            body: `${item.entity.name} shows the link now, and the Record lists it. The manager was told.`,
          }
        : {
            kind: 'success',
            title: 'Link refused',
            body: 'Nothing was published. The manager sees “Proof failed” with your reason.',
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
          <Link href={reviewPath('plutus', nextItem.id)}>
            {`Next script: ${nextItem.entity.name}`}
          </Link>
        ) : (
          <Link href={reviewPath('plutus')}>Back to the queue</Link>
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
          setChoice(value as PlutusChoice);
          if (!stale) setNotice(null);
        },
        options: [
          {
            value: 'publish',
            label: 'Publish the link',
            description: 'The link shows on the profile and in the Record.',
          },
          {
            value: 'refuse',
            label: 'Refuse',
            description: 'The manager sees “Proof failed” with your reason.',
          },
        ],
      }}
      writes={writes}
      save={{
        label: 'Save decision',
        pending,
        disabled: stale,
        onSave: () => void save(),
        cancelHref: reviewPath('plutus'),
      }}
      footer={
        stale ? (
          <Link href={reviewPath('plutus')}>Back to the queue</Link>
        ) : null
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

  const { action, transaction, script } = item;
  return (
    <>
      <ReviewCrumbs section="plutus" item={item.entity.name} />
      <ItemLayout
        title={title}
        state={state}
        meta={`${item.entity.name} · Sent ${longDate(item.foundAt)}`}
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
                      {action.title ?? action.id}
                    </span>,
                  ],
                  [
                    'Action',
                    <span key="a" translate="no">
                      {action.id}
                    </span>,
                  ],
                  [
                    'Deposit return address',
                    <span key="r" className="flex flex-col gap-1">
                      <span translate="no">{action.stakeAddress}</span>
                      <span className="type-body-small text-text-secondary">
                        A script address: no key can sign a message for it.
                      </span>
                    </span>,
                  ],
                ]}
              />
            </ReadingSection>
            <ReadingSection title="The transaction">
              <Facts
                rows={[
                  [
                    'Transaction',
                    <span key="h" className="flex flex-col gap-1">
                      <span translate="no">{transaction.hash}</span>
                      <span className="type-body-small text-text-secondary">
                        {blockLine(transaction)}
                      </span>
                    </span>,
                  ],
                  [
                    'Metadata, label 1694',
                    <pre key="m" className={code} translate="no" dir="ltr">
                      {metadataText(transaction.metadata)}
                    </pre>,
                  ],
                ]}
              />
            </ReadingSection>
            <ReadingSection title="The script">
              <Facts
                rows={[
                  [
                    'Script hash',
                    <span key="s" translate="no">
                      {scriptLine(script)}
                    </span>,
                  ],
                  [
                    'The script, as on chain',
                    <pre
                      key="c"
                      className={`${code} max-h-64 overflow-auto`}
                      translate="no"
                      dir="ltr"
                      tabIndex={0}
                      role="region"
                      aria-label="The script’s CBOR, as on chain"
                    >
                      {script.cbor}
                    </pre>,
                  ],
                ]}
              />
              <Link href={script.explorerUrl} external>
                View the script on the explorer
              </Link>
            </ReadingSection>
            <ReadingSection title="What to check">
              <ul className="type-body flex list-disc flex-col gap-2 ps-5">
                {plutusChecks.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </ReadingSection>
          </>
        }
        panel={panel}
      />
    </>
  );
}
