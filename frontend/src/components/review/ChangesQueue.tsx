'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { StatePanel } from '@/components/ui/StatePanel';
import { EntityTile } from '@/components/entities/EntityTile';
import {
  changesTotals,
  changesWrites,
  fieldNames,
  joinAnd,
  kindLabel,
  logoLine,
  type LogoMeasure,
  longDate,
  shortDate,
  websiteDomain,
  type ChangeChoice,
  type Writes,
} from '@/lib/reviewCopy';
import { detailLogo, detailText } from '@/lib/entityDetails';
import {
  entityLogoSource,
  isUploadedLogo,
} from '@/services/requests/entityDetails';
import {
  listChanges,
  readChanges,
  reviewConflict,
  reviewNotFound,
  saveChanges,
  type ChangesItem,
  type ReviewChange,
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
  FieldNotice,
  ItemLayout,
  ReasonField,
  type Notice,
} from './ReviewParts';
import { QueueList } from './QueueTable';
import { reviewKey, useReviewRefresh, useReviewSession } from './useReview';

const changesTitle = (item: ChangesItem) => `Changes to ${item.entity.name}`;
const reasonId = (change: ReviewChange) => `review-change-${change.id}`;
const order = ['name', 'website', 'logo'] as const;
/** "Name, website and logo": field names as one sentence's start. */
const fieldList = (fields: ReviewChange['field'][]) =>
  joinAnd(
    fields.map((field, index) =>
      index ? fieldNames[field].toLowerCase() : fieldNames[field],
    ),
  );
const whatChanged = (item: ChangesItem) =>
  fieldList(
    order.filter((field) => item.changes.some((c) => c.field === field)),
  );
/** What the page says once the decisions are saved. */
function savedBody(approved: ReviewChange['field'][], total: number) {
  const told = `The manager was told about ${total === 1 ? 'it' : `all ${total}`}.`;
  if (!approved.length) return `Nothing changed on the profile. ${told}`;
  const shown =
    approved.length === 1
      ? `${fieldList(approved)} shows on the profile now and is in the Record.`
      : `${fieldList(approved)} show on the profile now and are in the Record.`;
  return `${shown} ${told}`;
}
const rightsStatement = 'I have the right to use this logo';

export function ChangesList() {
  return (
    <QueueList
      queue="changes"
      load={listChanges}
      caption="Changes waiting, oldest first"
      getRowKey={(item) => item.entity.id}
      href={(item) => reviewPath('changes', item.entity.slug)}
      title={(item) => <span translate="no">{item.entity.name}</span>}
      columns={[
        {
          key: 'entity',
          header: 'Entity',
          cell: (item) => (
            <span className="type-body-small text-text-secondary">
              {kindLabel(item.entity.kind)}
            </span>
          ),
        },
        { key: 'what', header: 'What changed', cell: whatChanged },
        { key: 'by', header: 'Asked by', cell: () => 'A manager' },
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
export function ChangesItemPage({ slug }: { slug: string }) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const query = useQuery({
    queryKey: reviewKey(identity, 'changes-item', slug),
    queryFn: ({ signal }) => readChanges(slug, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  // A saved item leaves the queue: keep what was decided on the page.
  const [decided, setDecided] = useState<ChangesItem | null>(null);
  const item = decided ?? query.data;
  useReviewTitle(item ? changesTitle(item) : null);
  if (reviewNotFound(query.error)) return <SiteNotFound pathname={pathname} />;
  if (query.isPending && !decided) return <ReviewLoading />;
  if (query.isError && !decided)
    return (
      <ItemLoadFailed
        section="changes"
        crumb={slug}
        title="We could not load these changes"
        onRetry={() => void query.refetch()}
      />
    );
  if (!item)
    return (
      <>
        <ReviewCrumbs section="changes" item={slug} />
        <StatePanel
          headingLevel={1}
          title="Nothing of this entity is waiting"
          actions={[
            {
              variant: 'secondary',
              href: reviewPath('changes'),
              children: 'Back to Changes waiting',
            },
          ]}
        >
          Its changes were decided, or the manager replaced them.
        </StatePanel>
      </>
    );
  return (
    <ChangesPage
      key={item.changes.map((c) => c.id).join()}
      item={item}
      onSaved={setDecided}
      reload={async () => {
        await query.refetch({ throwOnError: true });
      }}
    />
  );
}

type Saved = { writes: Writes; on: Date };

function ChangesPage({
  item,
  onSaved,
  reload,
}: {
  item: ChangesItem;
  onSaved: (item: ChangesItem) => void;
  reload: () => Promise<void>;
}) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const refresh = useReviewRefresh();
  const [choices, setChoices] = useState<Partial<Record<string, ChangeChoice>>>(
    {},
  );
  const [missing, setMissing] = useState<string[]>([]);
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
    queryKey: reviewKey(identity, 'changes', 'next', item.entity.id),
    queryFn: ({ signal }) => listChanges(1, signal),
    enabled: Boolean(saved),
    retry: false,
    select: (list) =>
      list.data.find((other) => other.entity.id !== item.entity.id) ?? null,
  });
  if (denied) return <SiteNotFound pathname={pathname} />;
  const { entity } = item;
  const changes = [...item.changes].sort(
    (a, b) => order.indexOf(a.field) - order.indexOf(b.field),
  );
  const writes = changesWrites(changes, choices, new Date());
  const choose = (id: string, choice: ChangeChoice) => {
    setChoices((current) => ({ ...current, [id]: choice }));
    setMissing((current) => current.filter((other) => other !== id));
    if (!stale) setNotice(null);
  };

  async function save() {
    if (pending || stale) return;
    if (changes.some((change) => !choices[change.id]))
      return setNotice({
        kind: 'danger',
        title: 'Decide every change',
        body: 'Approve or refuse each change before you save. Nothing was sent.',
      });
    const empty = changes.filter(
      (change) =>
        choices[change.id]?.decision === 'refuse' &&
        !choices[change.id]?.reason.trim(),
    );
    if (empty.length) {
      setMissing(empty.map((change) => change.id));
      return setNotice({
        kind: 'danger',
        title:
          empty.length === 1
            ? 'One refusal has no reason'
            : `${empty.length} refusals have no reason`,
        body: (
          <FieldNotice
            body={`Write why you refuse the ${empty
              .map((change) => fieldNames[change.field].toLowerCase())
              .join(' and the ')}. The manager reads it.`}
            fieldId={reasonId(empty[0])}
          />
        ),
      });
    }
    const on = new Date();
    setPending(true);
    setNotice(null);
    try {
      await saveChanges(
        entity.id,
        changes.map((change) => {
          const choice = choices[change.id] as ChangeChoice;
          return choice.decision === 'approve'
            ? { id: change.id, decision: 'approve' }
            : {
                id: change.id,
                decision: 'refuse',
                reason: choice.reason.trim(),
              };
        }),
      );
    } catch (error) {
      setPending(false);
      if (reviewNotFound(error)) return setDenied(true);
      if (reviewConflict(error)) {
        setStale(true);
        return setNotice({
          kind: 'warning',
          title: 'One of these changes is no longer waiting',
          body: 'The manager replaced it, or someone else decided it. Nothing was saved. Reload to see what is waiting now.',
        });
      }
      return setNotice({
        kind: 'danger',
        title: 'Your decisions were not saved',
        body: 'The profile and the manager are unchanged. Your choices and reasons are kept here. Try again.',
      });
    }
    setPending(false);
    const approved = changes
      .filter((change) => choices[change.id]?.decision === 'approve')
      .map((change) => change.field);
    setSaved({ writes: changesWrites(changes, choices, on), on });
    onSaved({
      ...item,
      changes: item.changes.map((change) => {
        const choice = choices[change.id] as ChangeChoice;
        return choice.decision === 'approve'
          ? { ...change, state: 'approved', decidedAt: on.toISOString() }
          : {
              ...change,
              state: 'declined',
              decidedAt: on.toISOString(),
              reason: choice.reason.trim(),
            };
      }),
    });
    setPageNotice({
      kind: 'success',
      title: 'Decisions saved',
      body: savedBody(approved, changes.length),
    });
    void refresh();
  }

  const done = item.changes.every((change) => change.state !== 'pending');
  const nextItem = next.data;
  const panel = done ? (
    <DecisionPanel
      title="Decisions"
      state={{ kind: 'neutral', label: 'Decided' }}
      stateLine={`Decided${saved ? ' by you' : ''}, ${longDate(saved?.on ?? new Date())}`}
      writes={saved ? saved.writes : undefined}
      footer={
        nextItem ? (
          <Link href={reviewPath('changes', nextItem.entity.slug)}>
            {`Next: changes to ${nextItem.entity.name}`}
          </Link>
        ) : (
          <Link href={reviewPath('changes')}>Back to the queue</Link>
        )
      }
    />
  ) : (
    <DecisionPanel
      title="Your decisions"
      notice={notice}
      noticeRef={noticeRef}
      state={{ kind: 'info', label: 'Waiting' }}
      stateLine={changesTotals(changes.map((change) => choices[change.id]))}
      writes={writes}
      save={{
        label: 'Save decisions',
        pending,
        disabled: stale,
        onSave: () => void save(),
        cancelHref: reviewPath('changes'),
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
    />
  );

  return (
    <>
      <ReviewCrumbs section="changes" item={changesTitle(item)} />
      <ItemLayout
        title={changesTitle(item)}
        state={
          done
            ? { kind: 'neutral', label: 'Decided' }
            : { kind: 'info', label: 'Waiting' }
        }
        meta={`${item.changes.length} change${item.changes.length === 1 ? '' : 's'} · Sent ${longDate(item.submittedAt)}`}
        notice={pageNotice}
        noticeRef={pageNoticeRef}
        reading={
          <>
            <p className="type-body">
              {`Asked by a manager of ${entity.name} on ${longDate(item.submittedAt)}. Each change is decided on its own; the manager sees each decision next to its field.`}
            </p>
            {changes.map((change) => (
              <ChangeCard
                key={change.id}
                change={change}
                entityName={entity.name}
                checkedDomains={item.checkedDomains}
                choice={choices[change.id]}
                disabled={pending}
                missing={missing.includes(change.id)}
                onChoose={(choice) => choose(change.id, choice)}
              />
            ))}
          </>
        }
        panel={panel}
      />
    </>
  );
}

function ChangeCard({
  change,
  entityName,
  checkedDomains,
  choice,
  disabled,
  missing,
  onChoose,
}: {
  change: ReviewChange;
  entityName: string;
  checkedDomains: string[];
  choice?: ChangeChoice;
  disabled: boolean;
  missing: boolean;
  onChoose: (choice: ChangeChoice) => void;
}) {
  const field = fieldNames[change.field];
  const domain =
    change.field === 'website' ? websiteDomain(change.newValue) : null;
  const otherDomain =
    domain !== null &&
    checkedDomains.length > 0 &&
    !checkedDomains.includes(domain);
  return (
    <article
      aria-labelledby={`${reasonId(change)}-title`}
      data-review-change={change.field}
      className="border-border-subtle bg-surface-raised rounded-medium gap-space-3 border-s-accent p-space-4 flex min-w-0 flex-col border border-s-[3px]"
    >
      <h2 id={`${reasonId(change)}-title`} className="type-title-sm">
        {field}
      </h2>
      <dl className="gap-space-4 grid grid-cols-1 md:grid-cols-2">
        <div className="gap-space-1 flex min-w-0 flex-col">
          <dt className="type-label text-text-secondary">Now on the profile</dt>
          <dd className="type-body">
            <Value
              change={change}
              value={change.oldValue}
              entityName={entityName}
            />
          </dd>
        </div>
        <div className="gap-space-1 flex min-w-0 flex-col">
          <dt className="type-label text-text-secondary">Asked for</dt>
          <dd className="type-body">
            <Value
              change={change}
              value={change.newValue}
              entityName={entityName}
              asked
            />
          </dd>
        </div>
      </dl>
      {otherDomain ? (
        <p
          className="type-body-small text-status-warning"
          data-review-domain-warning
        >
          The new domain is not the one the claim was checked against. Write to
          the manager at the old address if in doubt.
        </p>
      ) : null}
      {change.state === 'pending' ? (
        <>
          <RadioGroup
            label={`Your decision on the ${field.toLowerCase()}`}
            value={choice?.decision ?? ''}
            disabled={disabled}
            onValueChange={(decision) =>
              onChoose({
                decision: decision as ChangeChoice['decision'],
                reason: choice?.reason ?? '',
              })
            }
            options={[
              { value: 'approve', label: 'Approve' },
              { value: 'refuse', label: 'Refuse' },
            ]}
          />
          {choice?.decision === 'refuse' ? (
            <ReasonField
              id={reasonId(change)}
              label="Reason (the manager reads it)"
              value={choice.reason}
              limit={5000}
              disabled={disabled}
              error={
                missing
                  ? 'Write the reason. The manager reads it under the field.'
                  : undefined
              }
              onChange={(reason) => onChoose({ decision: 'refuse', reason })}
            />
          ) : null}
        </>
      ) : (
        <div className="gap-space-1 flex flex-col items-start">
          <Badge kind={change.state === 'approved' ? 'success' : 'neutral'}>
            {change.state === 'approved' ? 'Approved' : 'Refused'}
          </Badge>
          {change.reason ? (
            <p className="type-body-small whitespace-pre-wrap">
              {`Reason: “${change.reason}”`}
            </p>
          ) : null}
        </div>
      )}
    </article>
  );
}

function Value({
  change,
  value,
  entityName,
  asked,
}: {
  change: ReviewChange;
  value: unknown;
  entityName: string;
  asked?: boolean;
}) {
  if (change.field === 'logo') {
    const logo = detailLogo(value);
    if (!logo)
      return (
        <span className="gap-space-3 flex items-center">
          <EntityTile name={entityName} />
          <span className="type-body-small text-text-secondary">
            Initials: no logo shown yet
          </span>
        </span>
      );
    return (
      <LogoPreview
        path={logo.light}
        alt={asked ? 'Logo asked for' : 'Logo shown now'}
        rights={
          asked &&
          typeof logo.permission === 'string' &&
          logo.permission.startsWith(rightsStatement)
        }
      />
    );
  }
  const text = detailText(value);
  return text ? (
    <span className="wrap-anywhere whitespace-pre-wrap" translate="no">
      {text}
    </span>
  ) : (
    <span className="text-text-secondary">Nothing</span>
  );
}

type LogoFacts = LogoMeasure & { url: string };

/** What the line under a logo says while it is read, once read, or if it cannot be. */
function logoFactsText(facts: LogoFacts | null | 'failed') {
  if (facts === 'failed') return 'Its type and size could not be read.';
  return facts ? logoLine(facts) : 'Reading its type and size…';
}

/**
 * A logo read once, as a file: the image shows that file and the line says its
 * type, pixels and size. Only the API's own logo paths are sent the session.
 */
function LogoPreview({
  path,
  alt,
  rights,
}: {
  path: string;
  alt: string;
  rights: boolean;
}) {
  const src = entityLogoSource(path);
  const [facts, setFacts] = useState<LogoFacts | null | 'failed'>(null);
  useEffect(() => {
    const controller = new AbortController();
    let url: string | null = null;
    (async () => {
      try {
        // The API serves a waiting logo only to a reviewer, with the session cookie.
        const response = await fetch(src, {
          credentials: isUploadedLogo(path) ? 'include' : 'same-origin',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Logo unavailable');
        const blob = await response.blob();
        url = URL.createObjectURL(blob);
        const image = new Image();
        image.src = url;
        await image.decode();
        if (!controller.signal.aborted)
          setFacts({
            url,
            type: blob.type || 'image',
            bytes: blob.size,
            width: image.naturalWidth,
            height: image.naturalHeight,
          });
      } catch {
        if (!controller.signal.aborted) setFacts('failed');
      }
    })();
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, src]);
  const frame =
    'border-border-subtle bg-surface-page rounded-medium size-24 border object-contain';
  let image = <span aria-hidden="true" className={`${frame} block`} />;
  if (facts === 'failed')
    image = (
      // eslint-disable-next-line @next/next/no-img-element -- A logo waiting for review is served privately by the API, which the image optimizer cannot read.
      <img src={src} alt={alt} className={frame} />
    );
  else if (facts)
    image = (
      // eslint-disable-next-line @next/next/no-img-element -- The file already read above, shown from memory.
      <img src={facts.url} alt={alt} className={frame} />
    );
  return (
    <span className="gap-space-2 flex flex-col items-start">
      {image}
      <span
        className="type-body-small text-text-secondary"
        data-review-logo-facts
      >
        {logoFactsText(facts)}
        {rights ? ` · “${rightsStatement}” ticked` : ''}
      </span>
    </span>
  );
}
