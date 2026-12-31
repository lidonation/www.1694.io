'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { Link } from '@/components/ui/Link';
import { StatePanel } from '@/components/ui/StatePanel';
import { tieCopy, tieWrites, type TieChoice } from '@/lib/tieWrites';
import { longDate, shortDate, type Writes } from '@/lib/reviewCopy';
import {
  listTies,
  readTie,
  decideTie,
  tieActionTitle,
  type ReviewActionTie,
  type ReviewTie,
  type ReviewWorkRequest,
} from '@/services/requests/actionTies';
import {
  ReviewError,
  reviewConflict,
  reviewNotFound,
} from '@/services/requests/reviewer';
import { reviewPath } from '@/lib/reviewRoutes';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { headerDestinations } from '@/components/layout/header.types';
import { programmeNames } from '@/lib/entityBodyOfWork';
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
import { QueueList } from './QueueTable';
import { reviewKey, useReviewRefresh, useReviewSession } from './useReview';

const tieTitle = (item: ReviewTie) =>
  `${tieCopy(item).heading}: ${item.entity.name}`;
const reasonId = 'review-tie-reason';
const missingReason = 'Write why you refuse. The manager reads it.';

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
          key: 'request',
          header: 'Request',
          cell: (item) => <span translate="no">{tieCopy(item).subject}</span>,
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
          crumb="Tie request"
          title="We could not load this tie request"
          onRetry={() => void query.refetch()}
        />
      );
    return (
      <ItemGone
        section="ties"
        crumb="Tie request"
        title="This tie request is no longer waiting"
      >
        It was decided, or it is not in the queue. Only an approved request
        appears in the public Record.
      </ItemGone>
    );
  }
  return <TiePage item={query.data} />;
}

type Saved = { choice: TieChoice; writes: Writes; on: Date };
const waitingState = { kind: 'info', label: 'Waiting' } as const;

function TiePage({ item }: { item: ReviewTie }) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const refresh = useReviewRefresh();
  const [choice, setChoice] = useState<'' | TieChoice>('');
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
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
  const copy = tieCopy(item);
  const decidedStates = {
    tie: { kind: 'success', label: copy.approve.state },
    refuse: { kind: 'neutral', label: 'Refused' },
  } as const;
  const state = saved ? decidedStates[saved.choice] : waitingState;
  const writes = choice ? tieWrites(item, choice, reason, new Date()) : null;

  async function save() {
    if (busy.current || stale) return;
    if (!choice)
      return setNotice({
        kind: 'danger',
        title: 'Choose a decision',
        body: copy.undecided,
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
    busy.current = true;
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
      busy.current = false;
      setPending(false);
      if (item.kind !== 'action' && reviewConflict(error))
        return setNotice({
          kind: 'warning',
          title: 'This request cannot be approved',
          body: 'The work, its link or the award changed after it was sent, so there is nothing to approve. Nothing was saved. Refuse the request and say why.',
        });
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
    busy.current = false;
    setPending(false);
    setSaved({ choice, writes: tieWrites(item, choice, reason, on), on });
    setPageNotice({
      kind: 'success',
      ...(choice === 'tie' ? copy.approved : copy.refused),
    });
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
            label: copy.approve.label,
            description: copy.approve.description,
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
          item.kind === 'action' ? (
            <ActionReading item={item} />
          ) : (
            <WorkReading item={item} />
          )
        }
        panel={panel}
      />
    </>
  );
}

function ActionReading({ item }: { item: ReviewActionTie }) {
  const { action } = item;
  return (
    <>
      <ReadingSection title="The action">
        <Facts
          rows={[
            [
              'Title',
              <span key="t" translate="no">
                {tieActionTitle(action)}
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
              action.submittedAt ? longDate(action.submittedAt) : 'Not given',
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
                <span key="entities" className="gap-space-1 flex flex-col">
                  {action.tiedEntities.map((entity) => (
                    <TiedEntity key={entity.id} entity={entity} />
                  ))}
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
        <ChainEvidence item={item} />
        <p className="type-body-small text-text-secondary">
          A linked return address shows who gets the deposit back, not who wrote
          the action.
        </p>
      </ReadingSection>
    </>
  );
}

const workKindNames = {
  github_organisation: 'GitHub organisation',
  github_repository: 'GitHub repository',
  leaderboard_app: 'App on the cardano.org leaderboard',
} as const;
const sourceNames = {
  ...programmeNames,
  'cardano-treasury': 'Cardano treasury',
};
const linkNames = {
  confirmed: 'Linked and confirmed',
  suggested: 'Linked, not checked yet',
} as const;

function WorkReading({ item }: { item: ReviewWorkRequest }) {
  const { work, award } = item;
  const own = (value: string) => <span translate="no">{value}</span>;
  return (
    <>
      <ReadingSection title="The work">
        <Facts
          rows={[
            [
              'Name',
              work.kind === 'leaderboard_app' ? (
                own(work.title)
              ) : (
                <Link key="n" href={`https://github.com/${work.ref}`} external>
                  {own(work.title)}
                </Link>
              ),
            ],
            ['Kind', workKindNames[work.kind]],
            [
              'On the Body of work now',
              work.listed ? 'Yes, by its own name' : 'Not by its own name',
            ],
            [
              'Also held by',
              work.otherEntities.length ? (
                <span key="o" className="gap-space-1 flex flex-col">
                  {work.otherEntities.map((entity) => (
                    <TiedEntity key={entity.id} entity={entity} />
                  ))}
                </span>
              ) : (
                'No other entity'
              ),
            ],
          ]}
        />
        {item.kind === 'suggest_work' && work.otherEntities.length > 0 && (
          <p className="type-body-small text-text-secondary">
            If you add it, it is marked shared on every entity that lists it,
            and its commits count for none of them.
          </p>
        )}
      </ReadingSection>
      <ReadingSection title="The award">
        {award ? (
          <Facts
            rows={[
              ['Title', own(award.title)],
              [
                'Source',
                award.source
                  ? sourceNames[award.source]
                  : 'This entity no longer holds the award',
              ],
              [
                'Award',
                award.source === 'cardano-treasury' ? (
                  <Link
                    key="a"
                    href={`${headerDestinations.onChain}/${canonicalGovernanceActionId(award.id) ?? award.id}`}
                  >
                    {own(award.id)}
                  </Link>
                ) : (
                  own(award.id)
                ),
              ],
              [
                'Link on record now',
                award.link ? linkNames[award.link] : 'None',
              ],
            ]}
          />
        ) : (
          <p className="type-body">The manager named no award.</p>
        )}
      </ReadingSection>
      <ReadingSection title="Their evidence">
        <Link href={item.evidenceUrl} external>
          {own(item.evidenceUrl)}
        </Link>
      </ReadingSection>
    </>
  );
}

function TiedEntity({
  entity,
}: {
  entity: ReviewActionTie['action']['tiedEntities'][number];
}) {
  const name = <span translate="no">{entity.name}</span>;
  if (!entity.slug) return name;
  return <Link href={reviewPath('entities', entity.slug)}>{name}</Link>;
}
function ChainEvidence({ item }: { item: ReviewActionTie }) {
  const { chain, entity } = item;
  if (!chain.returnAddress)
    return (
      <p className="type-body">
        The indexed action gives no deposit return address.
      </p>
    );
  return (
    <p className="type-body">
      The deposit returns to <span translate="no">{chain.returnAddress}</span>
      {chain.linkInForce
        ? ', a link in force on '
        : ', not a link in force on '}
      <span translate="no">{entity.name}</span>.
    </p>
  );
}
