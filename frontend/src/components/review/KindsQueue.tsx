'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { headerDestinations } from '@/components/layout/header.types';
import {
  appearedOn,
  kindName,
  kindOptions,
  kindWrites,
  subjectNames,
  workTitle,
} from '@/lib/kindCopy';
import type { KindOfWork } from '@/lib/kindsOfWork';
import { longDate } from '@/lib/reviewCopy';
import { reviewPath } from '@/lib/reviewRoutes';
import {
  decideKind,
  listKinds,
  readKind,
  type KindItem,
  type KindRow,
  type KindState,
} from '@/services/requests/kindsOfWork';
import {
  ReviewError,
  reviewConflict,
  reviewNotFound,
} from '@/services/requests/reviewer';
import { QueueList } from './QueueTable';
import {
  ItemGone,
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
import { reviewKey, useReviewRefresh, useReviewSession } from './useReview';

export function KindsList() {
  return (
    <QueueList
      queue="kinds"
      load={listKinds}
      caption="Projects and open requests, those without a kind first, oldest first"
      getRowKey={(item) => item.id}
      href={(item) => reviewPath('kinds', item.id)}
      title={(item) => <span translate="no">{workTitle(item)}</span>}
      columns={[
        {
          key: 'work',
          header: 'Project or request',
          cell: (item) => (
            <span className="type-caption text-text-secondary">
              {subjectNames[item.subject]}
            </span>
          ),
        },
        {
          key: 'appeared',
          header: 'Funded or submitted',
          cell: (item) => appearedOn(item),
        },
        {
          key: 'suggested',
          header: 'Suggested',
          cell: (item) =>
            item.suggestion ? kindName(item.suggestion.kind) : 'Nothing',
        },
        {
          key: 'kind',
          header: 'Kind of work',
          cell: (item) =>
            item.current ? kindName(item.current.kind) : 'Waiting',
        },
      ]}
    />
  );
}

export function KindItemPage({ id }: { id: string }) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const client = useQueryClient();
  const queryKey = reviewKey(identity, 'kinds', 'item', id);
  const [opened, setOpened] = useState(0);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => readKind(id, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  useReviewTitle(query.data ? workTitle(query.data) : null);
  if (query.isPending) return <ReviewLoading />;
  if (!query.data) {
    const gone =
      query.error instanceof ReviewError && query.error.status === 404;
    if (!gone && reviewNotFound(query.error))
      return <SiteNotFound pathname={pathname} />;
    if (!gone)
      return (
        <ItemLoadFailed
          section="kinds"
          crumb="Choose a kind of work"
          title="We could not load this project or request"
          onRetry={() => void query.refetch()}
        />
      );
    return (
      <ItemGone
        section="kinds"
        crumb="Choose a kind of work"
        title="This is not a project or an open request"
      >
        A budget proposal leaves this queue when its cycle closes, when it is
        withdrawn or when it has a governance action. A request without a kind
        leaves when it is enacted or expires. Only Mainnet has projects and
        requests.
      </ItemGone>
    );
  }
  return (
    <KindPage
      key={opened}
      item={query.data}
      onSaved={(state) =>
        client.setQueryData<KindItem>(
          queryKey,
          (old) => old && { ...old, ...state },
        )
      }
      onReopen={async () => {
        const { isError } = await query.refetch();
        if (!isError) setOpened((n) => n + 1);
        return !isError;
      }}
    />
  );
}

const noteId = 'review-kind-note';
const missingNote = 'Write why this kind fits best. It is kept with the kind.';

function KindPage({
  item,
  onSaved,
  onReopen,
}: {
  item: KindItem;
  onSaved: (state: KindState) => void;
  /** False when the current kind could not be read, so this form stays. */
  onReopen: () => Promise<boolean>;
}) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const refresh = useReviewRefresh();
  const [choice, setChoice] = useState<'' | KindOfWork>(
    item.current?.kind ?? '',
  );
  // The item can be read again under an open form, so a save names the kind this form began from.
  const [revision] = useState(item.revision);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string>();
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pageNotice, setPageNotice] = useState<Notice | null>(null);
  const [savedOn, setSavedOn] = useState<Date | null>(null);
  const [stale, setStale] = useState(false);
  const [denied, setDenied] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);
  const pageNoticeRef = useRef<HTMLDivElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => noticeRef.current?.focus(), [notice]);
  useEffect(() => pageNoticeRef.current?.focus(), [pageNotice]);
  const next = useQuery({
    queryKey: reviewKey(identity, 'kinds', 'next', item.id),
    queryFn: ({ signal }) => listKinds(1, signal),
    enabled: Boolean(savedOn),
    retry: false,
    select: ({ data }) =>
      data.find((other) => other.id !== item.id && !other.current) ?? null,
  });
  if (denied) return <SiteNotFound pathname={pathname} />;

  const { current, suggestion } = item;
  const title = workTitle(item);
  const state = current
    ? ({ kind: 'success', label: kindName(current.kind) } as const)
    : ({ kind: 'info', label: 'Waiting' } as const);
  /** Copies the suggestion into the form; nothing is confirmed until the reviewer saves. */
  const take = (row: KindRow) => {
    setChoice(row.kind);
    setNote((old) => old.trim() || row.note);
    setNoteError(undefined);
    setNotice(null);
    noteRef.current?.focus();
  };

  async function save() {
    if (busy.current || stale) return;
    if (!choice)
      return setNotice({
        kind: 'danger',
        title: 'Choose a kind',
        body: 'Say what most of the money pays for before you save. Nothing was sent.',
      });
    if (!note.trim()) {
      setNoteError(missingNote);
      return setNotice({
        kind: 'danger',
        title: 'Something is missing',
        body: <FieldNotice body={missingNote} fieldId={noteId} />,
      });
    }
    busy.current = true;
    setPending(true);
    setNotice(null);
    try {
      onSaved(
        await decideKind(item.id, {
          kind: choice,
          note: note.trim(),
          revision,
        }),
      );
      setSavedOn(new Date());
      setPageNotice({
        kind: 'success',
        title: 'Kind of work saved',
        body: 'It is public now. An earlier kind is kept in the history.',
      });
      void refresh();
    } catch (error) {
      if (reviewConflict(error)) {
        setStale(true);
        setNotice({
          kind: 'warning',
          title: 'Someone else changed this kind',
          body: 'It changed after you opened it, so nothing you wrote was saved. Open the current kind and decide again.',
        });
      } else if (reviewNotFound(error)) setDenied(true);
      else
        setNotice({
          kind: 'danger',
          title: 'Your decision was not saved',
          body: 'Nothing changed. Your choice and your words are kept here. Try again.',
        });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  async function reopen() {
    if (await onReopen()) return;
    setNotice({
      kind: 'danger',
      title: 'We could not load the current kind',
      body: 'Nothing was changed. Try again.',
    });
  }

  const panel = savedOn ? (
    <DecisionPanel
      title="Decision"
      state={state}
      stateLine={`Saved by you, ${longDate(savedOn)}`}
      footer={
        <>
          {next.data ? (
            <Link href={reviewPath('kinds', next.data.id)}>
              {`Next: ${workTitle(next.data)}`}
            </Link>
          ) : null}
          <Link href={reviewPath('kinds')}>Back to the queue</Link>
        </>
      }
    />
  ) : (
    <DecisionPanel
      title={current ? 'Change this kind' : 'Your decision'}
      notice={notice}
      noticeRef={noticeRef}
      state={state}
      intro="When two kinds fit equally, take the one that is first in this list. Never force a fit: use Other."
      choices={{
        legend: 'What most of the money pays for',
        value: choice,
        disabled: pending || stale,
        onChange: (value) => {
          setChoice(value as KindOfWork);
          setNotice(null);
        },
        options: kindOptions,
      }}
      writes={choice ? kindWrites(choice) : null}
      save={{
        label: 'Save decision',
        pending,
        disabled: stale,
        onSave: () => void save(),
        cancelHref: reviewPath('kinds'),
      }}
      footer={
        stale ? (
          <Button variant="secondary" onClick={() => void reopen()}>
            Open the current kind
          </Button>
        ) : null
      }
    >
      <ReasonField
        id={noteId}
        fieldRef={noteRef}
        label="Why this kind (kept private)"
        value={note}
        limit={5000}
        disabled={pending || stale}
        error={noteError}
        onChange={(value) => {
          setNote(value);
          setNoteError(undefined);
        }}
      />
    </DecisionPanel>
  );

  return (
    <>
      <ReviewCrumbs section="kinds" item={title} />
      <ItemLayout
        title={title}
        state={state}
        meta={`${subjectNames[item.subject]} · ${appearedOn(item)}`}
        notice={pageNotice}
        noticeRef={pageNoticeRef}
        reading={
          <>
            <ReadingSection title="What it is for">
              <Facts
                rows={[
                  ...(item.subject === 'action'
                    ? []
                    : [
                        [
                          'ID',
                          <span key="id" translate="no">
                            {item.ref}
                          </span>,
                        ] satisfies [string, React.ReactNode],
                      ]),
                  [
                    'In its own words',
                    item.description?.trim() ? (
                      <span translate="no">{item.description}</span>
                    ) : item.actions.length ? (
                      'There is no text to show here. Read the action below.'
                    ) : (
                      'There is no text to show here.'
                    ),
                  ],
                  ...item.actions.map(
                    (id, index): [string, React.ReactNode] => [
                      item.actions.length === 1
                        ? 'Governance action'
                        : `Governance action ${index + 1} of ${item.actions.length}`,
                      <Link
                        key={id}
                        href={`${headerDestinations.onChain}/${id}`}
                      >
                        <span translate="no">{id}</span>
                      </Link>,
                    ],
                  ),
                ]}
              />
            </ReadingSection>
            {suggestion ? (
              <ReadingSection title="Suggestion">
                <p className="type-body-small text-text-secondary">
                  A suggestion is never published. Check it before you use it.
                </p>
                <KindLine row={suggestion} />
                <div>
                  <Button
                    variant="secondary"
                    disabled={pending || stale}
                    onClick={() => take(suggestion)}
                  >
                    {`Use ${kindName(suggestion.kind)}`}
                  </Button>
                </div>
              </ReadingSection>
            ) : null}
            {item.history.length ? (
              <ReadingSection title="Confirmed kinds, newest first">
                <ol className="gap-space-4 flex flex-col">
                  {item.history.map((row) => (
                    <li key={row.id}>
                      <KindLine row={row} />
                    </li>
                  ))}
                </ol>
              </ReadingSection>
            ) : null}
          </>
        }
        panel={panel}
      />
    </>
  );
}

function KindLine({ row }: { row: KindRow }) {
  return (
    <div className="gap-space-1 flex min-w-0 flex-col">
      <p className="type-body-strong">{kindName(row.kind)}</p>
      <p className="type-body-small whitespace-pre-wrap" translate="no">
        {row.note}
      </p>
      {row.reviewer && row.reviewedOn ? (
        <p className="type-caption text-text-secondary">
          By <span translate="no">{row.reviewer}</span>,{' '}
          {longDate(row.reviewedOn)}
        </p>
      ) : null}
    </div>
  );
}
