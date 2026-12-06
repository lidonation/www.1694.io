'use client';

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { useRouter } from '@/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { SelectButton } from '@/components/ui/SelectButton';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { StatePanel } from '@/components/ui/StatePanel';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { inputBase } from '@/components/ui/classes';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import {
  checkChangesAccess,
  disputeText,
  listReview,
  readReview,
  reviewEvidenceUrl,
  reviewNotFound,
  reviewQueues,
  saveReview,
  ReviewError,
  type Claim,
  type Dispute,
  type Decision,
  type ReviewQueue,
} from '@/services/requests/reviewer';
import { EntityDetailQueue } from './EntityDetailQueue';

const labels = {
  claims: 'Claims',
  disputes: 'Disputes',
  changes: 'Changes waiting',
};
const states = {
  submitted: 'Submitted',
  in_review: 'In review',
  approved: 'Approved',
  declined: 'Declined',
  open: 'Open',
  closed: 'Closed',
};
const subjects = {
  wrong_managers: 'Wrong managers',
  wrong_detail: 'Wrong detail',
  wrong_wallet: 'Wrong wallet',
  wrong_attribution: 'Wrong attribution',
  other: 'Other',
};
const text = (item: Claim | Dispute) =>
  'id' in item ? item.name : subjects[item.subject];
const itemId = (item: Claim | Dispute) =>
  'id' in item ? item.id : item.reference;
const date = (value: string) => {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? value
    : `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
};

export function ReviewerScreen({
  queue,
  id,
}: {
  queue: ReviewQueue;
  id?: string;
}) {
  const pathname = usePathname();
  const auth = useAuth();
  if (auth.isAuthenticating || auth.sessionChange) return <ReviewLoading />;
  const identity = auth.isAuthenticated
    ? `${auth.accountInfo?.stakeKeyBech32 ?? ''}:${sessionGeneration()}`
    : 'anonymous';
  return (
    <AuthorisedArea
      key={`${identity}:${queue}:${id ?? ''}`}
      {...{ identity, queue, id, pathname }}
    />
  );
}

function ReviewLoading() {
  return (
    <LoadingPlaceholder label="Loading">
      <Skeleton className="h-40" />
    </LoadingPlaceholder>
  );
}
function AuthorisedArea({
  identity,
  queue,
  id,
  pathname,
}: {
  identity: string;
  queue: ReviewQueue;
  id?: string;
  pathname: string;
}) {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [denied, setDenied] = useState(false);
  const query = useQuery({
    queryKey: ['review-private', identity, queue, id, page],
    queryFn: async ({ signal }) => {
      if (queue === 'changes')
        return { changes: await checkChangesAccess(signal) };
      if (id) return { item: await readReview(queue, id, signal) };
      return { list: await listReview(queue, page, signal) };
    },
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (denied || reviewNotFound(query.error))
    return <SiteNotFound pathname={pathname} />;
  if (query.isPending || (query.isFetching && !query.data))
    return <ReviewLoading />;
  if (!query.data)
    return (
      <StatePanel
        headingLevel={1}
        title="Could not load this page"
        actions={[
          { onClick: () => void query.refetch(), children: 'Try again' },
        ]}
      >
        Try again to load the page.
      </StatePanel>
    );
  return (
    <div className="base_container text-text-primary py-space-6 gap-space-6 grid min-w-0 wrap-anywhere lg:grid-cols-[15rem_minmax(0,1fr)]">
      <nav
        lang="en"
        aria-label="Review queues"
        className="gap-space-2 hidden content-start lg:flex lg:flex-col"
      >
        <p className="type-label w-full">Waiting for you</p>
        {reviewQueues.map((q) => (
          <Link
            key={q}
            href={`/review/${q}`}
            aria-current={q === queue ? 'page' : undefined}
          >
            {labels[q]}
          </Link>
        ))}
      </nav>
      <div className="lg:hidden" lang="en">
        <SelectButton
          label="Choose a review queue"
          value={queue}
          options={reviewQueues.map((q) => ({ value: q, label: labels[q] }))}
          onValueChange={(q) => router.push(`/review/${q}`)}
        />
      </div>
      <section
        className="gap-space-4 flex min-w-0 flex-col"
        aria-label={labels[queue]}
        lang={queue === 'changes' ? undefined : 'en'}
      >
        {queue === 'changes' ? (
          <EntityDetailQueue />
        ) : (
          <>
            <header>
              <p className="type-label text-text-secondary">Review</p>
              <h1 className="type-title-xl">{labels[queue]}</h1>
            </header>
            {query.data.item ? (
              <ReviewItem
                key={itemId(query.data.item)}
                item={query.data.item}
                queue={queue}
                onDenied={() => setDenied(true)}
                refresh={async () => {
                  await query.refetch({ throwOnError: true });
                }}
              />
            ) : query.data.list ? (
              <>
                <p className="type-body text-text-secondary">
                  Oldest first. Open an item to read the evidence and decide.
                </p>
                {query.data.list.data.length ? (
                  <div
                    className="border-border-subtle rounded-medium overflow-x-auto border"
                    tabIndex={0}
                    role="region"
                    aria-label={`${labels[queue]} table`}
                  >
                    <table className="type-body w-full text-left">
                      <thead className="bg-surface-sunken">
                        <tr>
                          {['Item', 'Entity', 'Submitted', 'State'].map(
                            (col) => (
                              <th key={col} scope="col" className="p-3">
                                {col}
                              </th>
                            ),
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {query.data.list.data.map((item) => (
                          <tr
                            key={itemId(item)}
                            className="border-border-subtle border-t"
                          >
                            <th scope="row" className="p-3">
                              <Link href={`/review/${queue}/${itemId(item)}`}>
                                {text(item)}
                              </Link>
                            </th>
                            <td className="p-3">{item.entityId}</td>
                            <td className="p-3">{date(item.submittedAt)}</td>
                            <td className="p-3">{states[item.state]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <StatePanel headingLevel={2} title="Nothing waiting">
                    There are no items on this page.
                  </StatePanel>
                )}
                <div className="flex gap-3">
                  <Button
                    disabled={page === 1}
                    variant="secondary"
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    disabled={!query.data.list.next}
                    variant="secondary"
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </Button>
                </div>
              </>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}

function ReviewItem({
  item,
  queue,
  onDenied,
  refresh,
}: {
  item: Claim | Dispute;
  queue: 'claims' | 'disputes';
  onDenied: () => void;
  refresh: () => Promise<void>;
}) {
  const claim = 'id' in item ? item : null;
  const dispute = 'reference' in item ? item : null;
  const evidence = claim && reviewEvidenceUrl(claim.publishedCodeUrl);
  const fields: [string, ReactNode][] = [
    ['Entity', item.entityId],
    ['Submitted', date(item.submittedAt)],
  ];
  if (claim)
    fields.push(
      ['Claimant', claim.name],
      ['Role', claim.role],
      ['Signed in with', claim.stakeKey],
      ['Email', claim.email],
      [
        'Email confirmation',
        claim.emailConfirmedAt
          ? `Confirmed ${date(claim.emailConfirmedAt)}`
          : 'Not confirmed',
      ],
      ['Claim code', <code key="claim-code">{claim.code}</code>],
      [
        'Published at',
        evidence ? (
          <Link key="evidence" href={evidence} external>
            Open the evidence website
          </Link>
        ) : (
          'Link unavailable'
        ),
      ],
      ['Note', claim.note || 'None'],
    );
  if (dispute)
    fields.push(
      ['Subject', subjects[dispute.subject]],
      ['Report', disputeText(dispute.text)],
      ['Contact', disputeText(dispute.email)],
      [
        'Signed in with',
        dispute.account ? disputeText(dispute.account) : 'Not signed in',
      ],
    );
  return (
    <>
      <Link href={`/review/${queue}`}>
        Back to {labels[queue].toLowerCase()}
      </Link>
      <a
        className="text-action-primary underline lg:hidden"
        href="#review-decision"
      >
        Go to your decision
      </a>
      <div className="gap-space-5 grid lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section
          aria-label="Evidence"
          className="gap-space-3 flex min-w-0 flex-col"
        >
          <h2 className="type-title-lg">{text(item)}</h2>
          {claim && (
            <p className="type-body text-text-secondary">
              Signing in shows only that this person holds a wallet. It is not
              evidence that they speak for the organisation. 1694.io does not
              fetch or check the evidence page for you.
            </p>
          )}
          <dl className="gap-space-3 grid">
            {fields.map(([label, value]) => (
              <div key={label} className="border-border-subtle border-b pb-3">
                <dt className="type-label text-text-secondary">{label}</dt>
                <dd className="type-body whitespace-pre-wrap">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <DecisionPanel {...{ item, queue, onDenied, refresh }} />
      </div>
    </>
  );
}

function DecisionPanel({
  item,
  queue,
  onDenied,
  refresh,
}: {
  item: Claim | Dispute;
  queue: 'claims' | 'disputes';
  onDenied: () => void;
  refresh: () => Promise<void>;
}) {
  const [choice, setChoice] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [needsReload, setNeedsReload] = useState(false);
  const [reloading, setReloading] = useState(false);
  const current = useRef<AbortController | null>(null);
  const notice = useRef<HTMLDivElement>(null);
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(
    () => () => {
      current.current?.abort();
    },
    [],
  );
  useEffect(() => {
    if (invalid) reasonField.current?.focus();
    else if (error || saved) notice.current?.focus();
  }, [error, invalid, saved]);
  const dispute = 'reference' in item;
  const canDecide = dispute
    ? item.state === 'open'
    : Boolean(
        item.emailConfirmedAt &&
        (item.state === 'submitted' || item.state === 'in_review'),
      );
  const needsReason = dispute || choice === 'decline';
  const textLimit = dispute ? 10000 : 5000;
  const startsReview = !dispute && item.state === 'submitted';
  let submitLabel = 'Save decision';
  if (pending) submitLabel = 'Saving…';
  else if (startsReview) submitLabel = 'Start review';
  else if (dispute) submitLabel = 'Close dispute';
  let decidedText = '';
  if (dispute) decidedText = disputeText(item.outcome ?? '');
  else if (item.reason) decidedText = item.reason;
  else if (!item.emailConfirmedAt)
    decidedText = 'Wait for the claimant to confirm their email.';

  async function reloadItem() {
    setReloading(true);
    try {
      await refresh();
      setNeedsReload(false);
      setError('');
      heading.current?.focus();
    } catch (failure) {
      if (reviewNotFound(failure)) onDenied();
      else setError('Could not reload this item. Try reloading again.');
    } finally {
      setReloading(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canDecide || needsReload || current.current) return;
    if (needsReason && (!reason.trim() || reason.length > textLimit)) {
      setInvalid(true);
      setError('Enter your reason before saving.');
      reasonField.current?.focus();
      return;
    }
    let body: Decision;
    if (dispute) body = { changed: false, words: reason };
    else if (startsReview) body = { decision: 'start_review' };
    else if (choice === 'approve') body = { decision: 'approve' };
    else if (choice === 'decline') body = { decision: 'decline', reason };
    else {
      setError('Choose a decision before saving.');
      return;
    }
    const controller = new AbortController();
    current.current = controller;
    setError('');
    setInvalid(false);
    setPending(true);
    setSaved(false);
    try {
      await saveReview(queue, itemId(item), body, controller.signal);
      if (controller.signal.aborted) return;
      setSaved(true);
      setChoice('');
      setReason('');
      try {
        await refresh();
      } catch (failure) {
        if (controller.signal.aborted) return;
        if (reviewNotFound(failure)) onDenied();
        else {
          setNeedsReload(true);
          setError('Decision saved, but the latest state could not be loaded.');
        }
      }
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (reviewNotFound(failure)) onDenied();
      else if (failure instanceof ReviewError && failure.status === 409) {
        setNeedsReload(true);
        setError(
          'Someone else moved this item. Reload to see its current state.',
        );
      } else
        setError('Could not save your decision. Your words are still here.');
    } finally {
      if (!controller.signal.aborted) {
        current.current = null;
        setPending(false);
      }
    }
  }
  return (
    <section
      className="border-border-subtle bg-surface-raised rounded-medium gap-space-3 flex h-fit flex-col border p-4"
      aria-labelledby="review-decision"
    >
      <h2
        ref={heading}
        id="review-decision"
        className="type-title-lg"
        tabIndex={-1}
      >
        Decision
      </h2>
      {!invalid && (error || saved) ? (
        <div ref={notice} tabIndex={-1}>
          <Alert
            kind={error ? 'danger' : 'success'}
            title={error || 'Decision saved'}
          >
            {null}
          </Alert>
        </div>
      ) : null}
      {needsReload && (
        <Button
          type="button"
          variant="secondary"
          disabled={reloading}
          onClick={() => void reloadItem()}
        >
          Reload item
        </Button>
      )}
      <p className="type-label">{states[item.state]}</p>
      {!canDecide ? (
        <p className="type-body whitespace-pre-wrap">{decidedText}</p>
      ) : (
        <form
          className="gap-space-3 flex flex-col"
          onSubmit={(event) => void submit(event)}
          noValidate
        >
          {!dispute && item.state === 'in_review' && (
            <RadioGroup
              label="Your decision"
              value={choice}
              onValueChange={(value) => {
                setChoice(value);
                if (!needsReload) setError('');
                setInvalid(false);
                setSaved(false);
              }}
              disabled={pending}
              options={[
                { value: 'approve', label: 'Approve' },
                { value: 'decline', label: 'Decline' },
              ]}
            />
          )}
          {needsReason && (
            <Field
              invalid={invalid}
              disabled={pending}
              className="flex flex-col gap-2"
            >
              <FieldLabel>{dispute ? 'Outcome' : 'Reason'}</FieldLabel>
              <Textarea
                ref={reasonField}
                className={`${inputBase} min-h-28 p-3`}
                aria-invalid={invalid}
                required
                maxLength={textLimit}
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                  if (invalid) setError('');
                  setInvalid(false);
                }}
              />
              <FieldDescription>
                {dispute
                  ? 'These words are saved to the private dispute, not the public Record.'
                  : 'The claimant reads your reason as written. It is not public.'}
              </FieldDescription>
              {invalid && (
                <FieldError match className="text-status-danger">
                  {error}
                </FieldError>
              )}
            </Field>
          )}
          <div className="bg-surface-sunken rounded-medium p-3">
            <h3 className="type-label">What this writes</h3>
            <p className="type-body">
              {!dispute && choice === 'approve'
                ? 'Public Record: Claim approved.'
                : 'Nothing is added to the public Record.'}
            </p>
          </div>
          <Button type="submit" disabled={pending || needsReload}>
            {submitLabel}
          </Button>
        </form>
      )}
    </section>
  );
}
