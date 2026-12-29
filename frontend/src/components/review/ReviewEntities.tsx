'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import english from '../../../messages/en.json';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { LinkedWallet } from '@/components/entities/LinkedWallet';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { Modal } from '@/components/ui/Modal';
import { StatePanel } from '@/components/ui/StatePanel';
import { SearchField } from '@/components/ui/SearchField';
import { QUERY_KEYS } from '@/constants/queryKeys';
import { entityPath } from '@/lib/entityRoutes';
import { governanceActionPath } from '@/lib/governanceActionRoute';
import { kindLabel, longDate } from '@/lib/reviewCopy';
import {
  entityUndoWrites,
  entityUndoLabels,
  entityUndoIntros,
  entityWaitingLabel,
} from '@/lib/reviewEntityCopy';
import { drepLinkPath } from '@/lib/profileTabs';
import { reviewEntityMergePath, reviewPath } from '@/lib/reviewRoutes';
import { reviewNotFound, reviewConflict } from '@/services/requests/reviewer';
import {
  listReviewEntities,
  readReviewEntity,
  endReviewEntityRelation,
  entityDecisionReason,
  type ReviewEntityDetail,
  type EntityDecisionTarget,
} from '@/services/requests/reviewEntities';
import {
  ItemLoadFailed,
  ListStates,
  ReviewCrumbs,
  ReviewLoading,
  useReviewTitle,
} from './ReviewChrome';
import {
  NoticeBox,
  ReadingSection,
  ReasonField,
  WhatThisWrites,
  type Notice,
} from './ReviewParts';
import { ReviewDRepLink } from './ReviewDRepLink';
import { QueueTable, Pages } from './QueueTable';
import { reviewKey, useReviewRefresh, useReviewSession } from './useReview';

export function ReviewEntitiesList({ mergeFrom }: { mergeFrom?: string } = {}) {
  const { identity } = useReviewSession();
  const pathname = usePathname();
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: reviewKey(identity, 'entities', search, page),
    queryFn: ({ signal }) => listReviewEntities(search, page, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (reviewNotFound(query.error)) return <SiteNotFound pathname={pathname} />;
  const rows =
    query.data?.data.filter(({ entity }) => entity.slug !== mergeFrom) ?? [];
  return (
    <>
      <form
        role="search"
        className="gap-space-3 flex flex-wrap items-end"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(input.trim());
          setPage(1);
        }}
      >
        <div className="min-w-0 flex-1">
          <SearchField
            label="Search entities"
            placeholder="Entity name"
            labelVisible
            maxLength={512}
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
        </div>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>
      <ListStates
        loading={query.isPending}
        failed={query.isError}
        onRetry={() => void query.refetch()}
        failedCopy={{
          title: 'We could not load the entities',
          body: 'Nothing has changed. Try again.',
        }}
      >
        {rows.length ? (
          <QueueTable
            caption="Entities"
            rows={rows}
            getRowKey={(row) => row.entity.id}
            href={(row) =>
              mergeFrom
                ? reviewEntityMergePath(mergeFrom, row.entity.slug)
                : reviewPath('entities', row.entity.slug)
            }
            title={(row) => <span translate="no">{row.entity.name}</span>}
            columns={[
              { key: 'entity', header: 'Entity', cell: () => null },
              {
                key: 'kind',
                header: 'Kind',
                cell: (row) => kindLabel(row.entity.kind),
              },
              {
                key: 'managers',
                header: 'Managers',
                cell: (row) => row.entity.managers,
              },
              {
                key: 'links',
                header: 'Links in force',
                cell: (row) => row.linksInForce,
              },
              {
                key: 'waiting',
                header: 'Waiting',
                cell: (row) => entityWaitingLabel(row.waiting),
              },
            ]}
          />
        ) : (
          <StatePanel headingLevel={2} title="Nothing matches">
            Try another name.
          </StatePanel>
        )}
        <Pages page={page} next={Boolean(query.data?.next)} onPage={setPage} />
      </ListStates>
    </>
  );
}

type Target = EntityDecisionTarget & { label: string; trigger: HTMLElement };
const basis = {
  action_metadata: 'Tied by the action’s own metadata',
  public_record: 'Tied by the public record',
  lido_nation: 'Tied by a person at Lido Nation',
};
const drepBasis = {
  public_record: 'Linked by the public record',
  lido_nation: 'Linked by a person at Lido Nation',
};
export const actionHref = (id: string) =>
  `${governanceActionPath}/${encodeURIComponent(id)}`;
/** Public and manager caches an ended relationship must not outlive: entity-*, entities-* and the DRep record, which names its entity. */
export const publicEntityCache = (key: unknown) =>
  typeof key === 'string' &&
  (/^entit(y|ies)-/.test(key) || key === QUERY_KEYS.getSingleDRepKey);

export function ReviewEntityPage({ slug }: { slug: string }) {
  const pathname = usePathname();
  const { identity } = useReviewSession();
  const refresh = useReviewRefresh();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: reviewKey(identity, 'entity', slug),
    queryFn: ({ signal }) => readReviewEntity(slug, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [target, setTarget] = useState<Target | null>(null);
  const [linking, setLinking] = useState<HTMLElement | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useReviewTitle(query.data?.entity.name ?? null);
  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);
  if (reviewNotFound(query.error)) return <SiteNotFound pathname={pathname} />;
  if (query.isPending) return <ReviewLoading />;
  if (query.isError || !query.data)
    return (
      <ItemLoadFailed
        section="entities"
        crumb={slug}
        title="We could not load this entity"
        onRetry={() => void query.refetch()}
      />
    );
  const detail = query.data;
  const open = (
    kind: Target['kind'],
    id: string,
    label: string,
    trigger: HTMLElement,
  ) => {
    setNotice(null);
    setTarget({ kind, id, label, trigger });
  };
  const saved = (title: string) => {
    setTarget(null);
    setLinking(null);
    setNotice({
      kind: 'success',
      title,
      body: 'The change was saved. The public Record keeps it.',
    });
    void refresh();
    // Public pages and manager tabs must not keep an old relationship in their cache.
    void client.invalidateQueries({
      predicate: (q) => publicEntityCache(q.queryKey[0]),
    });
  };
  return (
    <>
      <ReviewCrumbs section="entities" item={detail.entity.name} />
      <header className="gap-space-2 flex flex-col items-start">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="type-title-xl"
          translate="no"
        >
          {detail.entity.name}
        </h1>
        <p className="type-body text-text-secondary">
          {kindLabel(detail.entity.kind)}
        </p>
        <Badge kind={detail.status === 'unclaimed' ? 'neutral' : 'info'}>
          {detail.status === 'unclaimed' ? 'Not claimed' : 'Claimed'}
        </Badge>
        <Link href={entityPath(slug)}>View public profile</Link>
      </header>
      {notice && <NoticeBox ref={noticeRef} notice={notice} />}
      <ReadingSection
        title={`Wallet links in force (${detail.linksInForce.length})`}
      >
        {detail.linksInForce.length ? (
          <NextIntlClientProvider locale="en" messages={english}>
            {detail.linksInForce.map((row) => (
              <LinkedWallet
                key={row.id}
                stakeAddress={row.stakeAddress}
                action={{
                  title: row.action.title || row.action.id,
                  href: actionHref(row.action.id),
                }}
                method={
                  row.method.startsWith('transaction')
                    ? 'transaction'
                    : 'signed-message'
                }
                provedAt={row.provedAt}
                otherActions={row.sharedWithActions}
              >
                {row.method === 'signed_message_offline' && (
                  <p className="type-body-small">Signed offline</p>
                )}
                <Button
                  variant="secondary"
                  onClick={(e) =>
                    open('revoke', row.id, row.stakeAddress, e.currentTarget)
                  }
                >
                  {entityUndoLabels.revoke.trigger}
                </Button>
              </LinkedWallet>
            ))}
          </NextIntlClientProvider>
        ) : (
          <p>No wallet link is in force.</p>
        )}
      </ReadingSection>
      {detail.endedLinks.length > 0 && (
        <ReadingSection title="Ended">
          {detail.endedLinks.map((row) => (
            <article
              key={row.id}
              className="border-border-subtle gap-space-2 py-space-3 flex flex-col border-b"
            >
              <p className="type-body-strong break-all" translate="no">
                {row.stakeAddress}
              </p>
              <Link href={actionHref(row.action.id)}>
                {row.action.title || row.action.id}
              </Link>
              <p>
                {row.state === 'revoked'
                  ? 'Revoked by Lido Nation'
                  : 'Withdrawn by the entity'}
                , <time dateTime={row.endedAt}>{longDate(row.endedAt)}</time>
              </p>
              {row.reason && (
                <p className="whitespace-pre-wrap" translate="no">
                  {row.reason}
                </p>
              )}
            </article>
          ))}
        </ReadingSection>
      )}
      <ReadingSection title={`Managers (${detail.managers.length})`}>
        {detail.managers.map((row) => (
          <article
            key={row.claimId}
            className="border-border-subtle gap-space-3 py-space-3 flex flex-wrap items-start justify-between border-b"
          >
            <div className="min-w-0">
              <p className="type-body-strong" translate="no">
                {row.name}
              </p>
              <p>
                <span translate="no">{row.role}</span> · claim approved, since{' '}
                <time dateTime={row.approvedAt}>
                  {longDate(row.approvedAt)}
                </time>
              </p>
            </div>
            <Button
              variant="secondary"
              onClick={(e) =>
                open('remove', row.claimId, row.name, e.currentTarget)
              }
            >
              {entityUndoLabels.remove.trigger}
            </Button>
          </article>
        ))}
        {!detail.managers.length && <p>No one manages this profile.</p>}
        <p className="type-body-small text-text-secondary">
          Each manager is an account with its own approved claim. A manager who
          leaves, or is removed, keeps no access; their links stay until
          withdrawn or revoked. When the last manager goes, the profile is not
          claimed.
        </p>
      </ReadingSection>
      <ReadingSection
        title={`Governance actions tied (${detail.actions.length})`}
      >
        <p className="type-body-small text-text-secondary">
          An action tied by its own metadata or by a person can be untied, with
          a reason. The action page then names no entity.
        </p>
        {detail.actions.map((row) => (
          <article
            key={row.ref}
            className="border-border-subtle gap-space-3 py-space-3 flex flex-wrap items-start justify-between border-b"
          >
            <div className="min-w-0">
              <Link href={actionHref(row.id)}>
                <span translate="no">{row.title || row.id}</span>
              </Link>
              <p className="type-body-small">
                {basis[row.basis]} · {longDate(row.recordedOn)}
              </p>
            </div>
            <Button
              variant="secondary"
              onClick={(e) =>
                open('untie', row.ref, row.title || row.id, e.currentTarget)
              }
            >
              {entityUndoLabels.untie.trigger}
            </Button>
          </article>
        ))}
        {!detail.actions.length && (
          <p>No governance action is tied to this entity.</p>
        )}
      </ReadingSection>
      {detail.untiedActions.length > 0 && (
        <ReadingSection title="Untied">
          {detail.untiedActions.map((row) => (
            <article
              key={row.ref}
              className="border-border-subtle gap-space-2 py-space-3 flex flex-col border-b"
            >
              <Link href={actionHref(row.id)}>
                <span translate="no">{row.title || row.id}</span>
              </Link>
              <p>
                Untied by Lido Nation,{' '}
                <time dateTime={row.untiedAt}>{longDate(row.untiedAt)}</time>
              </p>
              <p className="whitespace-pre-wrap" translate="no">
                {row.reason}
              </p>
            </article>
          ))}
        </ReadingSection>
      )}
      <ReadingSection title={`DReps linked (${detail.dreps.length})`}>
        <p className="type-body-small text-text-secondary">
          Link a DRep only when a public source the organisation controls gives
          its DRep ID. A matching name is not enough: anyone can register a DRep
          under any name.
        </p>
        {detail.dreps.map((row) => (
          <article
            key={row.id}
            className="border-border-subtle gap-space-3 py-space-3 flex flex-wrap items-start justify-between border-b"
          >
            <div className="gap-space-1 flex min-w-0 flex-1 flex-col break-all">
              <Link href={drepLinkPath(row.id)}>
                <span translate="no">{row.id}</span>
              </Link>
              <p className="type-body-small">
                {drepBasis[row.basis]} · {longDate(row.recordedOn)}
              </p>
              <p
                className="type-body-small break-words whitespace-pre-wrap"
                translate="no"
              >
                {row.evidence}
              </p>
            </div>
            <Button
              variant="secondary"
              onClick={(e) => open('unlink', row.id, row.id, e.currentTarget)}
            >
              {entityUndoLabels.unlink.trigger}
            </Button>
          </article>
        ))}
        {!detail.dreps.length && <p>No DRep is linked to this entity.</p>}
        <div>
          <Button
            variant="secondary"
            onClick={(e) => {
              setNotice(null);
              setLinking(e.currentTarget);
            }}
          >
            Link a DRep
          </Button>
        </div>
      </ReadingSection>
      <ReadingSection title="The same organisation listed twice?">
        <div>
          <Button variant="secondary" href={reviewEntityMergePath(slug)}>
            Merge with another entry
          </Button>
        </div>
      </ReadingSection>
      <Button variant="secondary" href={reviewPath('entities')}>
        Back to Entities
      </Button>
      {linking && (
        <ReviewDRepLink
          entity={detail.entity}
          finalFocus={() =>
            linking.isConnected ? linking : headingRef.current
          }
          onClose={() => setLinking(null)}
          onSaved={() => saved('DRep linked')}
        />
      )}
      {target && (
        <EntityDecision
          key={`${target.kind}:${target.id}`}
          target={target}
          detail={detail}
          finalFocus={() =>
            target.trigger.isConnected ? target.trigger : headingRef.current
          }
          onClose={() => setTarget(null)}
          onSaved={() => saved(entityUndoLabels[target.kind].done)}
          onNotFound={() => void query.refetch()}
        />
      )}
    </>
  );
}

function EntityDecision({
  target,
  detail,
  finalFocus,
  onClose,
  onSaved,
  onNotFound,
}: {
  target: Target;
  detail: ReviewEntityDetail;
  finalFocus: () => HTMLElement | null;
  onClose: () => void;
  onSaved: () => void;
  onNotFound: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const last = target.kind === 'remove' && detail.managers.length === 1;
  const { confirm: label, keep } = entityUndoLabels[target.kind];
  const titles = {
    revoke: 'Revoke this link?',
    untie: `Untie this action from ${detail.entity.name}?`,
    unlink: `Unlink this DRep from ${detail.entity.name}?`,
    remove: `Remove ${target.label}${last ? ', the last manager' : ''}?`,
  };
  const title = titles[target.kind];
  useEffect(() => {
    const active = new AbortController();
    controller.current = active;
    return () => active.abort();
  }, []);
  const save = async () => {
    if (savingRef.current) return;
    try {
      entityDecisionReason(target.kind, reason);
    } catch {
      setError('Write a reason first, without control characters.');
      field.current?.focus();
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setFailure('');
    try {
      await endReviewEntityRelation(
        detail.entity.id,
        target,
        reason,
        controller.current?.signal,
      );
      onSaved();
    } catch (e) {
      if (controller.current?.signal.aborted) return;
      if (reviewNotFound(e)) {
        onClose();
        onNotFound();
        return;
      }
      setFailure(
        reviewConflict(e)
          ? 'Someone else changed this entity. Reload the page before trying again.'
          : 'Nothing has changed. Your reason is kept. Try again.',
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const writes = entityUndoWrites(
    target.kind,
    target.label,
    detail.entity.name,
    reason,
    last,
    new Date(),
  );
  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open && !savingRef.current) onClose();
      }}
      finalFocus={finalFocus}
      title={title}
      focusTitle
      size="preferences"
      dismissible={!saving}
      hideCloseButton={saving}
      actions={
        <>
          <Button
            pending={saving}
            pendingLabel="Saving…"
            onClick={() => void save()}
          >
            {label}
          </Button>
          <Button variant="secondary" disabled={saving} onClick={onClose}>
            {keep}
          </Button>
        </>
      }
    >
      <div className="gap-space-4 py-space-2 flex flex-col">
        {last && (
          <Alert kind="warning" title="This is the only manager">
            The profile becomes Not claimed. Its wallet links stay listed until
            withdrawn or revoked, and anyone may claim it again.
          </Alert>
        )}
        <p className="type-body-strong break-all" translate="no">
          {target.label}
        </p>
        <p>{entityUndoIntros[target.kind]}</p>
        {failure && (
          <Alert kind="danger" title="Your change was not saved">
            {failure}
          </Alert>
        )}
        <ReasonField
          id="entity-review-reason"
          label="Reason (shown in the Record)"
          value={reason}
          onChange={(v) => {
            setReason(v);
            setError('');
          }}
          error={error}
          disabled={saving}
          fieldRef={field}
          limit={target.kind === 'revoke' ? 1000 : 5000}
        />
        {target.kind === 'remove' && (
          <p className="type-body-small">
            The reason is sent to the removed manager. The public Record never
            names them.
          </p>
        )}
        <WhatThisWrites writes={writes} />
      </div>
    </Modal>
  );
}
