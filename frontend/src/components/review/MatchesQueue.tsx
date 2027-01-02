'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Money } from '@/components/formatting/Money';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { headerDestinations } from '@/components/layout/header.types';
import {
  enactedOn,
  matchLine,
  matchWrites,
  shortContract,
  vendorChanges,
  vendorOpen,
  withdrawalTitle,
  type MatchChoice,
} from '@/lib/matchCopy';
import { longDate, shortDateTime } from '@/lib/reviewCopy';
import { reviewPath } from '@/lib/reviewRoutes';
import {
  ReviewError,
  reviewConflict,
  reviewNotFound,
} from '@/services/requests/reviewer';
import {
  decideTreasuryMatch,
  listTreasuryMatches,
  readTreasuryMatch,
  type TreasuryDecision,
  type TreasuryMatch,
  type TreasuryMatchItem,
  type TreasuryMatchState,
} from '@/services/requests/treasuryMatches';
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
import { SuggestField } from './SuggestField';
import { VendorFacts, VendorReview } from './VendorReview';
import { reviewKey, useReviewRefresh, useReviewSession } from './useReview';

export function MatchesList() {
  return (
    <QueueList
      queue="treasury"
      load={listTreasuryMatches}
      caption="Enacted withdrawals: no match first, then no reviewed vendor, oldest first"
      getRowKey={(item) => item.ref}
      href={(item) => reviewPath('treasury', item.id)}
      title={(item) => <span translate="no">{withdrawalTitle(item)}</span>}
      columns={[
        { key: 'withdrawal', header: 'Withdrawal', cell: () => null },
        {
          key: 'amount',
          header: 'Amount',
          cell: (item) => (
            <Money lovelace={item.amountLovelace} context="plain" />
          ),
        },
        { key: 'enacted', header: 'Enacted', cell: enactedOn },
        {
          key: 'suggested',
          header: 'Suggested',
          cell: (item) =>
            item.suggestions.length ? (
              <span translate="no">{matchLine(item.suggestions)}</span>
            ) : (
              'Nothing'
            ),
        },
        {
          key: 'state',
          header: 'State',
          cell: (item) =>
            item.matches.length ? (
              <>
                Matched: <span translate="no">{matchLine(item.matches)}</span>
                {vendorOpen(item.matches) ? '. Vendor not reviewed' : null}
              </>
            ) : (
              'Waiting'
            ),
        },
      ]}
    />
  );
}

export function MatchItemPage({ id }: { id: string }) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const client = useQueryClient();
  const queryKey = reviewKey(identity, 'treasury', 'item', id);
  const [opened, setOpened] = useState(0);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => readTreasuryMatch(id, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  useReviewTitle(query.data ? withdrawalTitle(query.data) : null);
  if (query.isPending) return <ReviewLoading />;
  if (!query.data) {
    const gone =
      query.error instanceof ReviewError && query.error.status === 404;
    if (!gone && reviewNotFound(query.error))
      return <SiteNotFound pathname={pathname} />;
    if (!gone)
      return (
        <ItemLoadFailed
          section="treasury"
          crumb="Match a withdrawal"
          title="We could not load this withdrawal"
          onRetry={() => void query.refetch()}
        />
      );
    return (
      <ItemGone
        section="treasury"
        crumb="Match a withdrawal"
        title="This is not an enacted withdrawal"
      >
        Only treasury withdrawals enacted on Mainnet are matched to projects.
      </ItemGone>
    );
  }
  return (
    <MatchPage
      key={opened}
      item={query.data}
      onSaved={(state) =>
        client.setQueryData<TreasuryMatchItem>(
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

type Row = {
  key: string;
  instanceId: string;
  projectId: string;
  /** The contract that came with the project; it goes when the project does. */
  filled: string;
};
const newRow = (match?: TreasuryMatch): Row => ({
  key: crypto.randomUUID(),
  instanceId: match?.instanceId ?? '',
  projectId: match?.projectId ?? '',
  filled: match?.instanceId ?? '',
});
const rowsOf = (matches: TreasuryMatch[], tracking: 'project' | 'contract') => {
  const rows = matches.filter((m) => m.tracking === tracking).map(newRow);
  return rows.length ? rows : [newRow()];
};
const evidenceId = 'review-match-evidence';
const rowId = (row: Row, field: 'project' | 'contract') =>
  `review-match-${field}-${row.key}`;
const missingEvidence = 'Write how you know. It is kept with the match.';
const savedLabels: Record<MatchChoice, string> = {
  project: 'Matched',
  contract: 'Contract level only',
  wallet: 'Ordinary wallet',
  none: 'Match removed',
};

function MatchPage({
  item,
  onSaved,
  onReopen,
}: {
  item: TreasuryMatchItem;
  onSaved: (state: TreasuryMatchState) => void;
  /** False when the current match could not be read, so this form stays. */
  onReopen: () => Promise<boolean>;
}) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const refresh = useReviewRefresh();
  const [choice, setChoice] = useState<'' | MatchChoice>(
    item.matches[0]?.tracking ?? '',
  );
  // Kept apart, so switching the kind and back loses nothing.
  const [lists, setLists] = useState(() => ({
    project: rowsOf(item.matches, 'project'),
    contract: rowsOf(item.matches, 'contract'),
  }));
  // The item can be read again under an open form, so a save names the match this form began from.
  const [revision, setRevision] = useState(item.revision);
  const [vendorPending, setVendorPending] = useState(false);
  const [evidence, setEvidence] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pageNotice, setPageNotice] = useState<Notice | null>(null);
  const [saved, setSaved] = useState<{ choice: MatchChoice; on: Date } | null>(
    null,
  );
  const [stale, setStale] = useState(false);
  const [denied, setDenied] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);
  const pageNoticeRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef<string | null>(null);
  useEffect(() => noticeRef.current?.focus(), [notice]);
  useEffect(() => pageNoticeRef.current?.focus(), [pageNotice]);
  useEffect(() => {
    if (focusNext.current) document.getElementById(focusNext.current)?.focus();
    focusNext.current = null;
  });
  const next = useQuery({
    queryKey: reviewKey(identity, 'treasury', 'next', item.id),
    queryFn: ({ signal }) => listTreasuryMatches(1, signal),
    enabled: Boolean(saved),
    retry: false,
    select: ({ data }) =>
      data.find((other) => other.id !== item.id && !other.matches.length) ??
      null,
  });
  if (denied) return <SiteNotFound pathname={pathname} />;

  const title = withdrawalTitle(item);
  const matched = item.matches.length > 0;
  const state = matched
    ? ({ kind: 'success', label: 'Matched' } as const)
    : ({ kind: 'info', label: 'Waiting' } as const);
  const locked = pending || stale || vendorPending;
  const noun = choice === 'contract' ? 'contract' : 'project';
  const rows = lists[noun];
  const setRows = (edit: (old: Row[]) => Row[]) =>
    setLists((old) => ({ ...old, [noun]: edit(old[noun]) }));
  const change = (row: Row, field: Partial<Row>) => {
    setRows((old) =>
      old.map((r) => (r.key === row.key ? { ...r, ...field } : r)),
    );
    setErrors({});
  };
  const add = () => {
    const row = newRow();
    focusNext.current = rowId(row, noun);
    setRows((old) => [...old, row]);
  };
  const remove = (index: number) => {
    const kept = rows.filter((_, i) => i !== index);
    focusNext.current = rowId(kept[Math.min(index, kept.length - 1)], noun);
    setRows(() => kept);
    setErrors({});
  };
  /** Copies a suggestion into the form; nothing is confirmed until the reviewer saves. */
  const take = (suggestion: TreasuryMatch) => {
    const { tracking } = suggestion;
    if (tracking !== 'wallet')
      setLists((old) => ({
        ...old,
        [tracking]: [
          ...old[tracking].filter(
            (row) =>
              (row.instanceId || row.projectId) &&
              (row.instanceId !== suggestion.instanceId ||
                row.projectId !== (suggestion.projectId ?? '')),
          ),
          newRow(suggestion),
        ],
      }));
    setChoice(tracking);
    setEvidence((old) => old.trim() || suggestion.evidence);
    setErrors({});
    setNotice(null);
    focusNext.current = evidenceId;
  };

  function check() {
    const found: Record<string, string> = {};
    if (choice === 'project' || choice === 'contract')
      for (const row of rows) {
        if (choice === 'project' && !row.projectId.trim())
          found[rowId(row, 'project')] = 'Enter a project ID.';
        if (!/^[a-f0-9]{56}$/.test(row.instanceId.trim()))
          found[rowId(row, 'contract')] =
            'Enter the contract ID: 56 characters, 0 to 9 and a to f.';
      }
    if (!evidence.trim()) found[evidenceId] = missingEvidence;
    return found;
  }

  async function save() {
    if (busy.current || stale) return;
    if (!choice)
      return setNotice({
        kind: 'danger',
        title: 'Choose a decision',
        body: 'Say what this withdrawal paid before you save. Nothing was sent.',
      });
    const found = check();
    setErrors(found);
    const [first] = Object.entries(found);
    if (first)
      return setNotice({
        kind: 'danger',
        title: 'Something is missing',
        body: <FieldNotice body={first[1]} fieldId={first[0]} />,
      });
    busy.current = true;
    setPending(true);
    setNotice(null);
    try {
      const state = await decideTreasuryMatch(item.id, decisionOf(choice));
      setRevision(state.revision);
      onSaved(state);
    } catch (error) {
      busy.current = false;
      setPending(false);
      if (reviewConflict(error)) {
        setStale(true);
        return setNotice({
          kind: 'warning',
          title: 'Someone else changed this match',
          body: 'It changed after you opened it, so nothing you wrote was saved. Open the current match and decide again.',
        });
      }
      if (error instanceof ReviewError && error.refusal)
        return setNotice({
          kind: 'danger',
          title: 'This match was refused',
          body: `${error.refusal} Nothing was saved.`,
        });
      if (reviewNotFound(error)) return setDenied(true);
      return setNotice({
        kind: 'danger',
        title: 'Your decision was not saved',
        body: 'Nothing changed. Your choice and your words are kept here. Try again.',
      });
    }
    busy.current = false;
    setPending(false);
    setSaved({ choice, on: new Date() });
    setPageNotice({
      kind: 'success',
      title: choice === 'none' ? 'Match removed' : 'Match saved',
      body:
        choice === 'none'
          ? 'The action page says the withdrawal is not matched yet, and it waits in the queue again.'
          : 'The action page shows it now. What it replaced is kept in the history.',
    });
    void refresh();
  }
  /** The same reviewer wrote both, so the match form goes on from the new revision. */
  function vendorSaved(state: TreasuryMatchState) {
    setRevision(state.revision);
    onSaved(state);
    setPageNotice({
      kind: 'success',
      title: 'Vendor saved',
      body: 'What it replaced is kept in the history.',
    });
    void refresh();
  }
  async function reopen() {
    if (await onReopen()) return;
    setNotice({
      kind: 'danger',
      title: 'We could not load the current match',
      body: 'Nothing was changed. Try again.',
    });
  }
  function decisionOf(tracking: MatchChoice): TreasuryDecision {
    const decided = { evidence: evidence.trim(), revision };
    if (tracking === 'project')
      return {
        tracking,
        projects: rows.map((row) => ({
          instanceId: row.instanceId.trim(),
          projectId: row.projectId.trim(),
        })),
        ...decided,
      };
    if (tracking === 'contract')
      return {
        tracking,
        instanceIds: rows.map((row) => row.instanceId.trim()),
        ...decided,
      };
    return { tracking, ...decided };
  }

  const contracts = item.known.contracts.map(({ instanceId, usedBy }) => ({
    value: instanceId,
    detail: usedBy ? `Used by “${usedBy}”` : undefined,
  }));
  const projects = [
    ...new Map(
      item.known.projects.map((project) => [project.projectId, project]),
    ).values(),
  ].map(({ projectId, instanceId }) => ({
    value: projectId,
    detail: `Contract ${shortContract(instanceId)}`,
  }));
  const pickProject = (row: Row, projectId: string) => {
    if (projectId === row.projectId) return;
    const holders = item.known.projects.filter(
      (project) => project.projectId === projectId,
    );
    const filled = holders.length === 1 ? holders[0].instanceId : '';
    change(row, {
      projectId,
      ...(!row.instanceId || row.instanceId === row.filled
        ? { instanceId: filled, filled }
        : {}),
    });
  };

  const panel = saved ? (
    <DecisionPanel
      title="Decision"
      state={{
        kind: saved.choice === 'none' ? 'neutral' : 'success',
        label: savedLabels[saved.choice],
      }}
      stateLine={`Saved by you, ${longDate(saved.on)}`}
      footer={
        <>
          {next.data ? (
            <Link href={reviewPath('treasury', next.data.id)}>
              {`Next withdrawal: ${withdrawalTitle(next.data)}`}
            </Link>
          ) : null}
          <Link href={reviewPath('treasury')}>Back to the queue</Link>
        </>
      }
    />
  ) : (
    <DecisionPanel
      title={matched ? 'Change this match' : 'Your decision'}
      notice={notice}
      noticeRef={noticeRef}
      state={state}
      choices={{
        legend: 'What this withdrawal paid',
        value: choice,
        disabled: locked,
        onChange: (value) => {
          setChoice(value as MatchChoice);
          setNotice(null);
          setErrors({});
        },
        options: [
          {
            value: 'project',
            label: 'One or more projects',
            description: 'The action page lists them.',
          },
          {
            value: 'contract',
            label: 'Contract level only',
            description: 'It paid treasury contracts with no vendor project.',
          },
          {
            value: 'wallet',
            label: 'An ordinary wallet',
            description: 'There is no contract to read.',
          },
          ...(matched
            ? [
                {
                  value: 'none',
                  label: 'Remove the match',
                  description: 'The withdrawal waits in the queue again.',
                },
              ]
            : []),
        ],
      }}
      writes={
        choice
          ? matchWrites(
              choice,
              rows.map((row) => row.projectId),
            )
          : null
      }
      save={{
        label: 'Save decision',
        pending,
        disabled: stale || vendorPending,
        onSave: () => void save(),
        cancelHref: reviewPath('treasury'),
      }}
      footer={
        stale ? (
          <Button variant="secondary" onClick={() => void reopen()}>
            Open the current match
          </Button>
        ) : null
      }
    >
      {choice === 'project' || choice === 'contract' ? (
        <div className="gap-space-4 flex min-w-0 flex-col">
          {rows.map((row, index) => (
            <fieldset
              key={row.key}
              className="gap-space-3 border-border-subtle rounded-medium p-space-3 flex min-w-0 flex-col border"
            >
              <legend className="type-label px-space-1">
                {`${noun === 'contract' ? 'Contract' : 'Project'} ${index + 1}`}
              </legend>
              {choice === 'project' ? (
                <SuggestField
                  id={rowId(row, 'project')}
                  label="Project ID"
                  description="As the contract writes it, such as EC-0001-25. It can hold commas."
                  value={row.projectId}
                  onChange={(value) => pickProject(row, value)}
                  suggestions={projects}
                  error={errors[rowId(row, 'project')]}
                  disabled={locked}
                  maxLength={200}
                />
              ) : null}
              <SuggestField
                id={rowId(row, 'contract')}
                label="Contract ID"
                description={
                  choice === 'project'
                    ? 'The treasury contract that holds the project now.'
                    : 'The treasury contract that was paid.'
                }
                value={row.instanceId}
                onChange={(instanceId) => change(row, { instanceId })}
                suggestions={contracts}
                error={errors[rowId(row, 'contract')]}
                disabled={locked}
                maxLength={56}
              />
              {rows.length > 1 ? (
                <div>
                  <Button
                    variant="text"
                    disabled={locked}
                    onClick={() => remove(index)}
                  >
                    {`Remove ${noun} ${index + 1}`}
                  </Button>
                </div>
              ) : null}
            </fieldset>
          ))}
          <div>
            <Button variant="secondary" disabled={locked} onClick={add}>
              {`Add another ${noun}`}
            </Button>
          </div>
        </div>
      ) : null}
      <ReasonField
        id={evidenceId}
        label={
          choice === 'none'
            ? 'Why the match is wrong (kept private)'
            : 'Evidence (kept private)'
        }
        value={evidence}
        limit={5000}
        disabled={locked}
        error={errors[evidenceId]}
        onChange={(value) => {
          setEvidence(value);
          setErrors({});
        }}
      />
    </DecisionPanel>
  );

  return (
    <>
      <ReviewCrumbs section="treasury" item={title} />
      <ItemLayout
        title={title}
        state={state}
        meta={
          <>
            <Money lovelace={item.amountLovelace} context="plain" /> · Enacted{' '}
            {enactedOn(item)}
          </>
        }
        notice={pageNotice}
        noticeRef={pageNoticeRef}
        reading={
          <>
            <ReadingSection title="The withdrawal">
              <Facts
                rows={[
                  [
                    'Action',
                    <Link
                      key="action"
                      href={`${headerDestinations.onChain}/${item.id}`}
                    >
                      <span translate="no">{item.id}</span>
                    </Link>,
                  ],
                  ...item.withdrawals.map(
                    (w, index): [string, React.ReactNode] => [
                      item.withdrawals.length === 1
                        ? 'Paid to'
                        : `Paid to, ${index + 1} of ${item.withdrawals.length}`,
                      <span key={w.address}>
                        <Money lovelace={w.amountLovelace} context="plain" />{' '}
                        {`to ${w.isScript ? 'a contract' : 'an ordinary wallet'}, `}
                        <span translate="no">{w.address}</span>
                      </span>,
                    ],
                  ),
                ]}
              />
            </ReadingSection>
            <ReadingSection title="Current match">
              {matched ? (
                <Matches
                  rows={item.matches}
                  known={item.known}
                  action={(row) =>
                    row.instanceId ? (
                      <VendorReview
                        actionId={item.id}
                        row={row}
                        revision={revision}
                        locked={locked}
                        onPending={setVendorPending}
                        onSaved={vendorSaved}
                        onReopen={onReopen}
                        onDenied={() => setDenied(true)}
                      />
                    ) : null
                  }
                />
              ) : (
                <p className="type-body">
                  Nobody has matched this withdrawal yet.
                </p>
              )}
            </ReadingSection>
            <ReadingSection title="Suggestions">
              {item.suggestions.length ? (
                <>
                  <p className="type-body-small text-text-secondary">
                    A suggestion is never published. Check it before you use it.
                  </p>
                  <Matches
                    rows={item.suggestions}
                    known={item.known}
                    action={
                      saved
                        ? undefined
                        : (row) => (
                            <Button
                              variant="secondary"
                              disabled={locked}
                              onClick={() => take(row)}
                            >
                              {`Use ${row.projectId ?? (row.instanceId ? `contract ${shortContract(row.instanceId)}` : 'an ordinary wallet')}`}
                            </Button>
                          )
                    }
                  />
                </>
              ) : (
                <p className="type-body">
                  There is no suggestion for this withdrawal.
                </p>
              )}
            </ReadingSection>
            {item.history.length ? (
              <ReadingSection title="History">
                <ol className="gap-space-3 flex flex-col">
                  {item.history.map((entry) => (
                    <li key={entry.id} className="gap-space-1 flex flex-col">
                      <p className="type-body">
                        {`${shortDateTime(entry.changedAt)}: `}
                        <HistoryLine {...entry} />
                      </p>
                      <p
                        className="type-body-small whitespace-pre-wrap"
                        translate="no"
                      >
                        {entry.evidence}
                      </p>
                      <p className="type-caption text-text-secondary">
                        By <span translate="no">{entry.reviewer}</span>
                      </p>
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

function HistoryLine({
  before,
  after,
}: Pick<TreasuryMatchItem['history'][number], 'before' | 'after'>) {
  const vendors = vendorChanges(before, after);
  const [from, to] = [matchLine(before), matchLine(after)];
  if (vendors.length && from === to) return <>{vendors.join('; ')}</>;
  return (
    <>
      {'from '}
      <span translate="no">{from}</span>
      {' to '}
      <span translate="no">{to}</span>
      {vendors.length ? `; ${vendors.join('; ')}` : null}
    </>
  );
}

const trackingLabels: Record<TreasuryMatch['tracking'], string> = {
  project: 'Project',
  contract: 'Contract level only',
  wallet: 'Ordinary wallet',
};

function ContractLine({ id, usedBy }: { id: string; usedBy?: string | null }) {
  return (
    <p className="type-body-small">
      Contract <span translate="no">{id}</span>
      {usedBy ? (
        <>
          , first used by <span translate="no">{usedBy}</span>
        </>
      ) : null}
    </p>
  );
}

function Matches({
  rows,
  known,
  action,
}: {
  rows: TreasuryMatch[];
  known: TreasuryMatchItem['known'];
  action?: (row: TreasuryMatch) => React.ReactNode;
}) {
  return (
    <ul className="gap-space-4 flex min-w-0 flex-col">
      {rows.map((row) => (
        <li
          key={`${row.instanceId}/${row.projectId}`}
          className="gap-space-1 flex min-w-0 flex-col items-start"
        >
          <Badge kind="neutral">{trackingLabels[row.tracking]}</Badge>
          {row.projectId ? (
            <p className="type-body-strong" translate="no">
              {row.projectId}
            </p>
          ) : null}
          {row.instanceId ? (
            <ContractLine
              id={row.instanceId}
              usedBy={
                known.contracts.find((c) => c.instanceId === row.instanceId)
                  ?.usedBy
              }
            />
          ) : null}
          <p className="type-body-small whitespace-pre-wrap" translate="no">
            {row.evidence}
          </p>
          {row.reviewer && row.reviewedOn ? (
            <p className="type-caption text-text-secondary">
              By <span translate="no">{row.reviewer}</span>,{' '}
              {longDate(row.reviewedOn)}
            </p>
          ) : null}
          <VendorFacts row={row} />
          {action?.(row)}
        </li>
      ))}
    </ul>
  );
}
