'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { StatePanel } from '@/components/ui/StatePanel';
import {
  claimState,
  claimWrites,
  emptyQueues,
  entityStatus,
  loadFailed,
  longDate,
  shortDate,
  shortDateTime,
  shortStake,
  type ClaimChoice,
  type Writes,
} from '@/lib/reviewCopy';
import {
  decideClaim,
  listClaims,
  readClaim,
  reviewConflict,
  reviewEvidenceUrl,
  reviewNotFound,
  type Claim,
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

const claimTitle = (claim: Claim) => `Claim on ${claim.entity.name}`;
const reasonId = 'review-claim-reason';

export function ClaimsList() {
  const pathname = usePathname();
  const { identity, stake } = useReviewSession();
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: reviewKey(identity, 'claims', page),
    queryFn: ({ signal }) => listClaims(page, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (reviewNotFound(query.error)) return <SiteNotFound pathname={pathname} />;
  return (
    <ListStates
      loading={query.isPending}
      failed={query.isError}
      onRetry={() => void query.refetch()}
      failedCopy={loadFailed('claims')}
    >
      {query.data && !query.data.data.length && page === 1 ? (
        <StatePanel headingLevel={2} title={emptyQueues.claims.title}>
          {emptyQueues.claims.body}
        </StatePanel>
      ) : (
        <>
          <QueueTable
            caption="Claims, oldest first"
            rows={query.data?.data ?? []}
            getRowKey={(claim) => claim.id}
            href={(claim) => `/review/claims/${claim.id}`}
            title={(claim) => <span translate="no">{claim.entity.name}</span>}
            columns={[
              {
                key: 'entity',
                header: 'Entity',
                cell: (claim) => (
                  <span className="type-body-small text-text-secondary">
                    {entityStatus(claim.entity)}
                  </span>
                ),
              },
              {
                key: 'claimant',
                header: 'Claimant',
                cell: (claim) => (
                  <span className="flex flex-col">
                    <span translate="no">{claim.name}</span>
                    <span className="text-text-secondary" translate="no">
                      {claim.role}
                    </span>
                  </span>
                ),
              },
              {
                key: 'email',
                header: 'Email address',
                cell: (claim) =>
                  claim.emailConfirmedAt ? (
                    <Badge kind="success">Confirmed</Badge>
                  ) : (
                    <Badge kind="warning">Not confirmed</Badge>
                  ),
              },
              {
                key: 'sent',
                header: 'Sent',
                cell: (claim) => shortDate(claim.submittedAt),
              },
              {
                key: 'state',
                header: 'State',
                cell: (claim) => (
                  <span className="flex flex-wrap items-center gap-1">
                    <span>{claimState(claim, stake)}</span>
                    {claim.entity.managers ? (
                      <Badge kind="warning">Already managed</Badge>
                    ) : null}
                  </span>
                ),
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

export function ClaimItem({ id }: { id: string }) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const query = useQuery({
    queryKey: reviewKey(identity, 'claim', id),
    queryFn: ({ signal }) => readClaim(id, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  useReviewTitle(query.data ? claimTitle(query.data) : null);
  if (reviewNotFound(query.error)) return <SiteNotFound pathname={pathname} />;
  if (query.isPending) return <ReviewLoading />;
  if (!query.data)
    return (
      <>
        <ReviewCrumbs section="claims" item="Claim" />
        <StatePanel
          headingLevel={1}
          title="We could not load this claim"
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
    <ClaimPage
      claim={query.data}
      reload={async () => {
        await query.refetch({ throwOnError: true });
      }}
    />
  );
}

type Saved = { choice: ClaimChoice; writes: Writes; on: Date };

function ClaimPage({
  claim,
  reload,
}: {
  claim: Claim;
  reload: () => Promise<void>;
}) {
  const pathname = usePathname();
  const { stake, identity } = useReviewSession();
  const refresh = useReviewRefresh();
  const [choice, setChoice] = useState<'' | 'approve' | 'decline'>('');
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
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => noticeRef.current?.focus(), [notice]);
  useEffect(() => pageNoticeRef.current?.focus(), [pageNotice]);
  // A saved decision stands even if reading the claim back failed.
  const decided =
    Boolean(saved) || claim.state === 'approved' || claim.state === 'declined';
  const next = useQuery({
    queryKey: reviewKey(identity, 'claims', 'next', claim.id),
    queryFn: ({ signal }) => listClaims(1, signal),
    enabled: decided,
    retry: false,
    select: (list) => list.data.find((other) => other.id !== claim.id) ?? null,
  });
  if (denied) return <SiteNotFound pathname={pathname} />;

  const confirmed = Boolean(claim.emailConfirmedAt);
  const evidence = reviewEvidenceUrl(claim.publishedCodeUrl);
  const { entity } = claim;
  const today = new Date();
  const action: ClaimChoice | '' =
    claim.state === 'submitted' ? 'start_review' : choice;
  const writes = action ? claimWrites(claim, action, reason, today) : null;
  const state = {
    kind:
      saved?.choice === 'approve' || claim.state === 'approved'
        ? ('success' as const)
        : saved || claim.state === 'declined'
          ? ('neutral' as const)
          : confirmed
            ? ('info' as const)
            : ('warning' as const),
    label: saved
      ? saved.choice === 'approve'
        ? 'Approved'
        : 'Declined'
      : claimState(claim, stake),
  };
  const startedLine =
    claim.state === 'in_review' && claim.reviewStartedAt
      ? `In review · started by ${
          claim.reviewStartedBy === stake
            ? 'you'
            : shortStake(claim.reviewStartedBy ?? '')
        }, ${longDate(claim.reviewStartedAt)}`
      : undefined;

  async function save() {
    if (pending || stale || !action) {
      if (!action)
        setNotice({
          kind: 'danger',
          title: 'Choose a decision',
          body: 'Approve or decline before you save. Nothing was sent.',
        });
      return;
    }
    if (action === 'decline' && !reason.trim()) {
      setMissing(true);
      setNotice({
        kind: 'danger',
        title: 'Write a reason before you decline',
        body: (
          <FieldNotice
            body="The claimant reads it on the profile, in the band only they see."
            fieldId={reasonId}
          />
        ),
      });
      return;
    }
    setPending(true);
    setNotice(null);
    const on = new Date();
    const snapshot = claimWrites(claim, action, reason, on);
    try {
      await decideClaim(
        claim.id,
        action === 'decline'
          ? { decision: 'decline', reason }
          : { decision: action },
      );
    } catch (error) {
      setPending(false);
      if (reviewNotFound(error)) return setDenied(true);
      if (reviewConflict(error)) {
        setStale(true);
        return setNotice({
          kind: 'warning',
          title: 'This claim has moved on',
          body: 'Someone else decided it, or the claimant has not confirmed the email address. Nothing you chose was saved. Reload to see where it stands.',
        });
      }
      return setNotice({
        kind: 'danger',
        title: 'Your decision was not saved',
        body: 'Nothing changed on the profile and the claimant was not told. Your choice and your reason are kept here. Try again.',
      });
    }
    setPending(false);
    void refresh();
    if (action === 'start_review')
      setPageNotice({
        kind: 'success',
        title: 'Review started',
        body: 'The claimant was told their claim is being checked. Approve or decline once you have read the evidence.',
      });
    else {
      setSaved({ choice: action, writes: snapshot, on });
      setPageNotice(
        action === 'approve'
          ? {
              kind: 'success',
              title: 'Claim approved',
              body: `${claim.name}’s account manages ${entity.name} from now on. The Record shows the approval and the claimant was told.`,
            }
          : {
              kind: 'success',
              title: 'Claim declined',
              body: 'The claimant was told, in your words. Nothing was added to the Record.',
            },
      );
    }
    setChoice('');
    setReason('');
    try {
      await reload();
    } catch (error) {
      if (reviewNotFound(error)) setDenied(true);
    }
  }

  let panel;
  if (decided) {
    const approved = saved
      ? saved.choice === 'approve'
      : claim.state === 'approved';
    const nextClaim = next.data;
    panel = (
      <DecisionPanel
        title="Decision"
        state={state}
        stateLine={`${approved ? 'Approved' : 'Declined'}${saved ? ' by you' : ''}, ${longDate(claim.decidedAt ?? saved?.on ?? today)}`}
        intro={
          !saved && claim.reason ? (
            <p>The reason, in the reviewer’s words: “{claim.reason}”</p>
          ) : undefined
        }
        writes={saved ? saved.writes : undefined}
        footer={
          <div className="flex flex-col gap-3">
            {approved ? (
              <p className="type-body-small text-text-secondary">
                A decision cannot be undone here. To end this account’s access,
                use Entities › {entity.name} › Managers.
              </p>
            ) : null}
            {nextClaim ? (
              <Link href={`/review/claims/${nextClaim.id}`}>
                {`Next claim: ${nextClaim.entity.name}`}
              </Link>
            ) : (
              <Link href="/review/claims">Back to the queue</Link>
            )}
          </div>
        }
      />
    );
  } else if (!confirmed)
    panel = (
      <DecisionPanel
        title="Your decision"
        state={state}
        intro={
          <p>
            You can decide once the claimant confirms the email address. Until
            then the claim is not reviewed and the claimant sees “Confirm your
            email address”.
          </p>
        }
        footer={
          <div>
            <Button disabled>Approve</Button>
          </div>
        }
      />
    );
  else
    panel = (
      <DecisionPanel
        title="Your decision"
        notice={notice}
        noticeRef={noticeRef}
        state={state}
        stateLine={startedLine}
        intro={
          claim.state === 'submitted' ? (
            <p>
              Start the review so the claimant knows someone is reading it. You
              then approve or decline.
            </p>
          ) : undefined
        }
        choices={
          claim.state === 'in_review'
            ? {
                legend: 'Your decision',
                value: choice,
                disabled: pending,
                onChange: (value) => {
                  setChoice(value as 'approve' | 'decline');
                  setMissing(false);
                  if (!stale) setNotice(null);
                },
                options: [
                  {
                    value: 'approve',
                    label: 'Approve',
                    description: `${claim.name} ${entity.managers ? 'also manages' : 'manages'} the profile from now on.`,
                  },
                  {
                    value: 'decline',
                    label: 'Decline',
                    description: 'The profile stays as it is.',
                  },
                ],
              }
            : undefined
        }
        writes={writes}
        save={{
          label: claim.state === 'submitted' ? 'Start review' : 'Save decision',
          pending,
          disabled: stale,
          onSave: () => void save(),
          cancelHref: '/review/claims',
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
        {choice === 'decline' ? (
          <ReasonField
            id={reasonId}
            label="Reason (the claimant reads it)"
            value={reason}
            limit={5000}
            disabled={pending}
            fieldRef={reasonRef}
            error={
              missing ? 'Write the reason. The claimant reads it.' : undefined
            }
            onChange={(value) => {
              setReason(value);
              setMissing(false);
            }}
          />
        ) : null}
      </DecisionPanel>
    );

  return (
    <>
      <ReviewCrumbs section="claims" item={claimTitle(claim)} />
      <ItemLayout
        title={claimTitle(claim)}
        state={state}
        meta={`Sent ${longDate(claim.submittedAt)} · Claim code ${claim.code}`}
        notice={pageNotice}
        noticeRef={pageNoticeRef}
        reading={
          <>
            {entity.managers && !decided ? (
              <Alert kind="warning" title="This profile already has a manager">
                {`${entity.managers === 1 ? 'One account manages' : `${entity.managers} accounts manage`} ${entity.name}. Approving adds another manager and removes no one. The ${entity.managers === 1 ? 'manager was' : 'managers were'} told that someone asked to manage the profile, not who.`}
              </Alert>
            ) : null}
            <ReadingSection title="The claimant">
              <Facts
                rows={[
                  [
                    'Name',
                    <span key="n" translate="no">
                      {claim.name}
                    </span>,
                  ],
                  [
                    `Role at ${entity.name}`,
                    <span key="r" translate="no">
                      {claim.role}
                    </span>,
                  ],
                  [
                    'Signed in with',
                    <span key="s" className="flex flex-col gap-1">
                      <code className="type-mono-small wrap-anywhere">
                        {claim.stakeKey}
                      </code>
                      <span className="type-body-small text-text-secondary">
                        Signing in shows only that this person holds a wallet.
                        It is not evidence that they speak for the organisation.
                      </span>
                    </span>,
                  ],
                ]}
              />
            </ReadingSection>
            <ReadingSection title="The email address">
              <Facts
                rows={[
                  [
                    'Address',
                    <span key="a" className="flex flex-col items-start gap-1">
                      <span translate="no">{claim.email}</span>
                      {claim.emailConfirmedAt ? (
                        <Badge kind="success">{`Confirmed ${shortDateTime(claim.emailConfirmedAt)}`}</Badge>
                      ) : (
                        <Badge kind="warning">
                          {`Not confirmed${claim.emailLinkSentAt ? ` · link sent ${shortDate(claim.emailLinkSentAt)}` : ''}${claim.emailLinkExpiresAt ? `, expires ${shortDate(claim.emailLinkExpiresAt)}` : ''}`}
                        </Badge>
                      )}
                      <span className="type-body-small text-text-secondary">
                        {entity.domain
                          ? `The public record names the domain ${entity.domain} for ${entity.name}.`
                          : `The public record names no website for ${entity.name}.`}
                      </span>
                    </span>,
                  ],
                ]}
              />
            </ReadingSection>
            <ReadingSection title="The claim code">
              <Facts
                rows={[
                  [
                    'Code',
                    <code key="c" className="type-mono-small">
                      {claim.code}
                    </code>,
                  ],
                ]}
              />
            </ReadingSection>
            <ReadingSection title="Published at">
              {evidence ? (
                <Link href={evidence} external>
                  {evidence.replace(/^https:\/\//, '')}
                </Link>
              ) : (
                <p className="type-body">The link cannot be opened safely.</p>
              )}
              <p className="type-body-small text-text-secondary">
                Open the link and find the code yourself. 1694.io does not fetch
                or check the page for you.
              </p>
            </ReadingSection>
            <ReadingSection title="The note">
              <p className="type-body whitespace-pre-wrap" translate="no">
                {claim.note || 'No note.'}
              </p>
            </ReadingSection>
            <EntityFacts entity={entity} />
          </>
        }
        panel={panel}
      />
    </>
  );
}
