'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import {
  Field as UiField,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { SiteNotFound } from '@/app/[locale]/not-found';
import { useAuth } from '@/context/authContext';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import { Pagination } from '@/components/ui/Pagination';
import { StatePanel } from '@/components/ui/StatePanel';
import { inputBase } from '@/components/ui/classes';
import {
  detailLogo,
  detailText,
  type QueuedDetailChange,
} from '@/lib/entityDetails';
import { entityPath, isEntitySlug } from '@/lib/entityRoutes';
import {
  decideDetailChange,
  entityLogoSource,
  getDetailQueue,
  type DecideResult,
} from '@/services/requests/entityDetails';
import { useEntityDate } from './useEntityDate';

type Notice = {
  result: DecideResult | 'declined';
  entity: string;
  field: string;
};
const noticeKind = {
  decided: 'success',
  declined: 'success',
  gone: 'warning',
  'not-found': 'danger',
  failed: 'danger',
} as const;

/** Changes to a name, logo or website waiting for a person at Lido Nation. */
export function EntityDetailQueue() {
  const t = useTranslations('entityReview');
  const pathname = usePathname();
  const { isAuthenticated, isAuthenticating, accountInfo, sessionChange } =
    useAuth();
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<Notice | null>(null);
  const noticeBox = useRef<HTMLDivElement>(null);
  const identity = isAuthenticated ? (accountInfo?.stakeKeyBech32 ?? '') : '';
  const query = useQuery({
    queryKey: ['entity-review-details', identity, page],
    queryFn: ({ signal }) => getDetailQueue(page, signal),
    enabled: !isAuthenticating && !sessionChange,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (notice) noticeBox.current?.focus();
  }, [notice]);
  const answer = query.data;
  const lastPage = answer?.status === 'found' ? answer.queue.totalPages : 0;
  // Decisions can empty the last page: step back to one that has changes.
  if (lastPage && page > lastPage) setPage(lastPage);
  const noticeText = ({ result, entity, field }: Notice) => {
    if (result === 'decided') return t('approved', { entity, field });
    if (result === 'declined') return t('declined', { entity });
    return t(result === 'gone' ? 'gone' : 'decisionFailed');
  };
  if (answer?.status === 'not-found')
    return <SiteNotFound pathname={pathname} />;
  return (
    <div className="base_container text-text-primary py-space-6 gap-space-6 flex min-w-0 flex-col wrap-anywhere">
      <header className="gap-space-3 flex max-w-3xl flex-col">
        <h1 className="type-title-xl">{t('title')}</h1>
        <p className="type-body text-text-secondary">{t('intro')}</p>
      </header>
      {notice ? (
        <div ref={noticeBox} tabIndex={-1} data-review-notice={notice.result}>
          <Alert kind={noticeKind[notice.result]} title={noticeText(notice)}>
            {null}
          </Alert>
        </div>
      ) : null}
      {!answer || query.isFetching ? (
        <LoadingPlaceholder label={t('loading')}>
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </LoadingPlaceholder>
      ) : answer.status === 'failed' ? (
        <StatePanel
          title={t('failedTitle')}
          headingLevel={2}
          actions={[
            {
              variant: 'secondary',
              onClick: () => void query.refetch(),
              children: t('retry'),
            },
          ]}
        >
          {t('failedBody')}
        </StatePanel>
      ) : answer.queue.data.length === 0 ? (
        <StatePanel title={t('empty')} headingLevel={2}>
          {null}
        </StatePanel>
      ) : (
        <>
          <p className="type-label" data-review-count>
            {t('count', { count: answer.queue.totalItems })}
          </p>
          <ol className="gap-space-5 flex flex-col">
            {answer.queue.data.map((change) => (
              <li key={change.id}>
                <QueuedChange
                  change={change}
                  onDecided={(next) => {
                    setNotice(next);
                    if (next.result !== 'failed') void query.refetch();
                  }}
                />
              </li>
            ))}
          </ol>
          {answer.queue.totalPages > 1 ? (
            <Pagination
              label={t('pages')}
              page={page}
              pageCount={answer.queue.totalPages}
              pageSize={answer.queue.itemsPerPage}
              onPageChange={setPage}
            />
          ) : null}
        </>
      )}
    </div>
  );
}

function QueuedChange({
  change,
  onDecided,
}: {
  change: QueuedDetailChange;
  onDecided: (notice: Notice) => void;
}) {
  const t = useTranslations('entityReview');
  const date = useEntityDate();
  const heading = useId();
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const [pending, setPending] = useState(false);
  const reasonField = useRef<HTMLTextAreaElement>(null);
  const entity = change.entityName ?? t('unnamed');
  const field = t(`fields.${change.field}`);
  useEffect(() => {
    if (refusing) reasonField.current?.focus();
  }, [refusing]);

  async function decide(input: Parameters<typeof decideDetailChange>[1]) {
    if (pending) return;
    setPending(true);
    const result = await decideDetailChange(change.id, input);
    setPending(false);
    onDecided({
      result:
        result === 'decided' && input.decision === 'decline'
          ? 'declined'
          : result,
      entity,
      field: t(`fields.${change.field}`),
    });
  }
  function refuse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason.trim()) {
      setMissing(true);
      reasonField.current?.focus();
      return;
    }
    void decide({ decision: 'decline', reason });
  }
  return (
    <article
      aria-labelledby={heading}
      className="border-border-subtle bg-surface-raised gap-space-4 flex flex-col rounded-lg border p-5"
      data-review-change={change.field}
    >
      <div className="flex flex-col gap-1">
        <h2 id={heading} className="type-title-sm">
          {t.rich('change', {
            field,
            entity,
            profile: (chunks) => {
              const name = (
                <span translate="no" lang="und">
                  {chunks}
                </span>
              );
              return isEntitySlug(change.entitySlug) ? (
                <Link href={entityPath(change.entitySlug)}>{name}</Link>
              ) : (
                name
              );
            },
          })}
        </h2>
        <p className="type-body-small text-text-secondary">
          {t('submitted', { date: date(change.submittedAt) })}
        </p>
      </div>
      <dl className="gap-space-4 grid grid-cols-1 md:grid-cols-2">
        <Value
          label={t('now')}
          field={change.field}
          value={change.oldValue}
          alt={t('oldLogo')}
        />
        <Value
          label={t('asked')}
          field={change.field}
          value={change.newValue}
          alt={t('newLogo')}
        />
      </dl>
      {refusing ? (
        <form
          noValidate
          onSubmit={refuse}
          aria-label={t('reason')}
          className="gap-space-3 flex flex-col"
        >
          <UiField
            name="reason"
            invalid={missing ? true : undefined}
            disabled={pending}
            className="flex flex-col gap-1.5"
          >
            <FieldLabel className="type-label text-text-primary">
              {t('reason')}
            </FieldLabel>
            <Textarea
              ref={reasonField}
              name="reason"
              rows={4}
              required
              maxLength={5000}
              value={reason}
              onValueChange={(value) => {
                setReason(value);
                setMissing(false);
              }}
              className={`${inputBase} rounded-medium h-auto min-h-28 resize-y px-3 py-2`}
            />
            <FieldDescription className="type-body-small text-text-secondary">
              {t('reasonHint')}
            </FieldDescription>
            {missing ? (
              <FieldError match className="type-body-small text-status-danger">
                {t('reasonRequired')}
              </FieldError>
            ) : null}
          </UiField>
          <div className="gap-space-3 flex flex-wrap">
            <Button
              type="submit"
              pending={pending}
              pendingLabel={t('sendRefusal')}
              data-agent-confirm={t('sendRefusal')}
            >
              {t('sendRefusal')}
            </Button>
            <Button
              variant="text"
              type="button"
              disabled={pending}
              onClick={() => setRefusing(false)}
            >
              {t('cancel')}
            </Button>
          </div>
        </form>
      ) : (
        <div className="gap-space-3 flex flex-wrap">
          <Button
            pending={pending}
            pendingLabel={t('approve')}
            data-agent-confirm={t('approve')}
            onClick={() => void decide({ decision: 'approve' })}
          >
            {t('approve')}
          </Button>
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => setRefusing(true)}
          >
            {t('refuse')}
          </Button>
        </div>
      )}
    </article>
  );
}

function Value({
  label,
  field,
  value,
  alt,
}: {
  label: string;
  field: QueuedDetailChange['field'];
  value: unknown;
  alt: string;
}) {
  const t = useTranslations('entityReview');
  const logo = field === 'logo' ? detailLogo(value) : null;
  const text = detailText(value);
  let shown = <span className="text-text-secondary">{t('nothing')}</span>;
  if (logo)
    shown = (
      // eslint-disable-next-line @next/next/no-img-element -- A logo waiting for review is served privately by the API, which the image optimizer cannot read.
      <img
        src={entityLogoSource(logo.light)}
        alt={alt}
        className="border-border-subtle bg-surface-page rounded-medium size-24 border object-contain"
      />
    );
  else if (text)
    shown = (
      <span
        className="wrap-anywhere whitespace-pre-wrap"
        translate="no"
        lang="und"
      >
        {text}
      </span>
    );
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="type-label text-text-secondary">{label}</dt>
      <dd className="type-body">{shown}</dd>
    </div>
  );
}
