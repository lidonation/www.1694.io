'use client';

import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { cx, focusRing } from '@/components/ui/classes';
import { Link } from '@/components/ui/Link';
import { Pagination } from '@/components/ui/Pagination';
import { SelectButton } from '@/components/ui/SelectButton';
import { StatePanel } from '@/components/ui/StatePanel';
import { actionAnchorLink } from '@/lib/governanceActionAnchor';
import {
  getSurveyResponses,
  responseStatuses,
  surveyCsvHref,
  surveyCsvLicence,
  type ResponseRow,
} from '@/services/requests/getSurveyResponses';
import type { SurveyCount } from '@/services/requests/getSurveyTally';
import { roles } from './surveyPresentation';

type Ref = { tx_hash: string; survey_index: number };

export function SurveyCsvLinks({
  survey,
  tally,
}: {
  survey: Ref;
  tally?: SurveyCount;
}) {
  const t = useTranslations('surveyResponses');
  const href = (kind: 'responses' | 'tally') =>
    surveyCsvHref(survey.tx_hash, survey.survey_index, kind, tally);
  return (
    <div className="gap-x-space-4 gap-y-space-2 flex flex-wrap">
      {tally ? (
        <Link href={href('tally')} external>
          {t('tallyCsv')}
        </Link>
      ) : (
        <Link href={href('responses')} external>
          {t('responsesCsv')}
        </Link>
      )}
    </div>
  );
}

/** Shown beside a download, and published with it as its `license`. */
export function SurveyCsvLicence() {
  const t = useTranslations('surveyResponses');
  return (
    <p className="type-body-small text-text-secondary">
      {t.rich('csvLicence', {
        link: (chunks) => (
          <Link href={surveyCsvLicence} external inline>
            {chunks}
          </Link>
        ),
      })}
    </p>
  );
}

const kinds = ['role', 'status', 'reason'] as const;
const canPollReceipt = (until: number) => Date.now() < until;
const rowKey = (
  row: Pick<ResponseRow, 'slot' | 'tx_index' | 'response_index'>,
) => `${row.slot}:${row.tx_index}:${row.response_index}`;

type BadgeKind = ComponentProps<typeof Badge>['kind'];
const statusKinds: Partial<Record<ResponseRow['status'], BadgeKind>> = {
  counted: 'success',
  sealed: 'info',
  replaced: 'neutral',
};

function ResponseItem({
  row,
  role,
  status,
  kind,
  reason,
  single,
  mine,
}: {
  row: ResponseRow;
  role: string;
  status: string;
  kind: BadgeKind;
  reason?: string | null;
  // With one question, the row itself says what was answered.
  single?: boolean;
  mine?: boolean;
}) {
  const t = useTranslations('surveyResponses');
  const fmt = useFormatter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const { credential, credential_name: name, answers, rationale } = row;
  const slot = fmt.number(row.slot);
  const when =
    row.epoch === null
      ? t('slot', { slot })
      : t('epochSlot', { epoch: fmt.number(row.epoch), slot });
  const link = actionAnchorLink(rationale?.url ?? null);
  const hash = credential?.hash;
  const answer = single ? answers?.[0]?.text : undefined;
  return (
    <li className="border-border-subtle not-first:border-t">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className={cx(
          'ui-hover:bg-surface-sunken gap-x-space-4 gap-y-space-1 px-space-4 py-space-3 grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_1rem] items-center text-start sm:grid-cols-[minmax(0,1fr)_auto_1rem]',
          focusRing,
        )}
      >
        <span className="min-w-0">
          <span className={cx('block wrap-anywhere', !name && 'font-mono')}>
            {name ??
              (hash
                ? `${hash.slice(0, 10)}…${hash.slice(-6)}`
                : t('noCredential'))}
            {mine && (
              <span className="type-label text-action-primary ms-space-2 font-sans">
                {t('you')}
              </span>
            )}
          </span>
          <span className="type-body-small text-text-secondary block">
            {role} · {when}
          </span>
        </span>
        {/* On a phone a long status sits under the name instead of squeezing it. */}
        <span className="gap-space-2 row-start-2 flex min-w-0 flex-wrap items-center sm:row-start-auto sm:max-w-60 sm:justify-end">
          {answer && (
            <span className="type-body-strong line-clamp-2 wrap-anywhere">
              {answer}
            </span>
          )}
          {/* Beside its answer, a row is counted unless it says otherwise. */}
          {!(answer && kind === 'success') && (
            <Badge kind={kind}>{status}</Badge>
          )}
        </span>
        <span
          aria-hidden="true"
          className="text-action-primary col-start-2 row-start-1 sm:col-start-auto sm:row-start-auto"
        >
          {open ? '−' : '+'}
        </span>
      </button>
      <div
        id={id}
        hidden={!open}
        className="space-y-space-4 px-space-4 pt-space-1 pb-space-5"
      >
        {open && (
          <>
            {reason && <p>{reason}</p>}
            {answers?.length ? (
              <ul className="space-y-space-2 wrap-anywhere">
                {answers.map(({ question, text }, i) => (
                  <li key={`${question}:${i}`}>
                    {t('answerItem', { question: question + 1, text })}
                  </li>
                ))}
              </ul>
            ) : null}
            {link && (
              <Link href={link.href} external>
                {t('openRationale')}
              </Link>
            )}
            <dl className="type-body-small gap-space-2 grid wrap-anywhere">
              {hash && (
                <div>
                  <dt className="text-text-secondary">{t('credential')}</dt>
                  <dd className="font-mono">{hash}</dd>
                </div>
              )}
              {row.tx_hash && (
                <div>
                  <dt className="text-text-secondary">{t('transaction')}</dt>
                  <dd className="font-mono">{row.tx_hash}</dd>
                </div>
              )}
            </dl>
          </>
        )}
      </div>
    </li>
  );
}

export function SurveyResponses({
  survey,
  single,
  mine,
  revealDate,
  cancelled = false,
  receipt,
  onIndexed,
}: {
  survey: Ref;
  single?: boolean;
  // The signed-in credential's key hash, to point out the reader's own answers.
  mine?: string;
  revealDate?: Date | null;
  cancelled?: boolean;
  receipt?: { hash: string; pollUntil: number; indexed: boolean };
  onIndexed?: (hash: string) => void;
}) {
  const t = useTranslations('surveyResponses');
  const details = useTranslations('surveyDetail');
  const fmt = useFormatter();
  const answer = useTranslations('surveyDetail.answerSubmission');
  const receiptHash = receipt?.hash;
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<
    Partial<Record<(typeof kinds)[number], string>>
  >({});
  const [filtering, setFiltering] = useState(false);
  const filtersId = useId();
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const page = cursors.length;
  const after = cursors.at(-1);
  const applied = Object.values(filters).filter(Boolean).length;
  const firstUnfiltered = !after && !applied;
  const queryPrefix = [
    'survey-response-records',
    survey.tx_hash,
    survey.survey_index,
    cancelled,
  ] as const;
  const query = useQuery({
    queryKey: [...queryPrefix, filters, after],
    queryFn: ({ signal }) =>
      getSurveyResponses(
        survey.tx_hash,
        survey.survey_index,
        { ...filters, after },
        signal,
      ),
    retry: false,
    refetchInterval: (query) =>
      receipt &&
      !receipt.indexed &&
      firstUnfiltered &&
      canPollReceipt(receipt.pollUntil) &&
      !query.state.data?.data.some((row) => row.tx_hash === receipt.hash)
        ? 5_000
        : false,
  });
  const indexed = receipt?.indexed;
  const found = query.data?.data.some((row) => row.tx_hash === receiptHash);
  useEffect(() => {
    if (!receiptHash || indexed || !found) return;
    onIndexed?.(receiptHash);
    void queryClient.invalidateQueries({
      queryKey: ['survey-tally', survey.tx_hash, survey.survey_index],
    });
  }, [
    found,
    indexed,
    onIndexed,
    receiptHash,
    queryClient,
    survey.tx_hash,
    survey.survey_index,
  ]);
  const reasons = query.data?.reasons ?? [];
  const reasonLabel = (
    reason: string | null | undefined,
    legacy?: string | null,
  ) => {
    if (!reason) return legacy;
    const key = `exclusions.${reason}` as const;
    return t.has(key) ? t(key) : t('exclusions.unknown');
  };
  const roleName = (role: number | null) =>
    role !== null && roles[role]
      ? details(`roles.${roles[role]}`)
      : t('unknownRole');
  const options = {
    role: roles.map((_, role) => ({
      value: String(role),
      label: roleName(role),
    })),
    status: responseStatuses.map((status) => ({
      value: status,
      label: t(`statuses.${status}`),
    })),
    reason: reasons.map(({ reason }) => ({
      value: reason,
      label: reasonLabel(reason) ?? t('exclusions.unknown'),
    })),
  };
  const statusKind = (status: ResponseRow['status']): BadgeKind =>
    (!cancelled && statusKinds[status]) || 'warning';
  const statusText = (status: ResponseRow['status']) =>
    cancelled
      ? t('surveyCancelled')
      : status === 'sealed' && revealDate
        ? t('sealedUntil', {
            date: fmt.dateTime(revealDate, {
              dateStyle: 'medium',
              timeZone: 'UTC',
            }),
          })
        : t(`statuses.${status}`);
  return (
    <section className="space-y-space-4 min-w-0" aria-label={t('title')}>
      <div className="gap-x-space-4 gap-y-space-2 flex flex-wrap items-center justify-between">
        <h2 className="type-title-md">{details('whoAnswered')}</h2>
        <div className="gap-space-4 flex flex-wrap items-center">
          <Button
            variant="text"
            aria-expanded={filtering}
            aria-controls={filtersId}
            onClick={() => setFiltering(!filtering)}
          >
            {t('filter')}
            {applied > 0 && ` (${fmt.number(applied)})`}
          </Button>
          <SurveyCsvLinks survey={survey} />
        </div>
      </div>
      <SurveyCsvLicence />
      {receipt && (
        <>
          <Alert kind="success" title={answer('chainConfirmed')}>
            <span className="block">
              {indexed ? answer('indexed') : answer('indexing')}
            </span>
            <code className="wrap-anywhere">{receipt.hash}</code>
          </Alert>
          {firstUnfiltered && !indexed && !query.isError && (
            <Button
              type="button"
              variant="secondary"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              {answer('refreshResponses')}
            </Button>
          )}
        </>
      )}
      <div
        id={filtersId}
        hidden={!filtering}
        className={cx(filtering && 'gap-space-2 flex flex-wrap items-end')}
      >
        {kinds.map((kind) => (
          <SelectButton
            key={kind}
            label={t(kind)}
            showLabel
            value={filters[kind] ?? 'all'}
            options={[{ value: 'all', label: t('all') }, ...options[kind]]}
            onValueChange={(value) => {
              setFilters((state) => ({
                ...state,
                [kind]: value === 'all' ? undefined : value,
              }));
              setCursors([undefined]);
            }}
          />
        ))}
      </div>
      {query.isPending && <p role="status">{t('loading')}</p>}
      {query.isError && (
        <StatePanel
          title={t('unavailable')}
          actions={[
            { children: t('retry'), onClick: () => void query.refetch() },
          ]}
        >
          {page > 1 && (
            <button
              type="button"
              className="underline"
              onClick={() => setCursors([undefined])}
            >
              {t('firstPage')}
            </button>
          )}
        </StatePanel>
      )}
      {query.data && !query.isError && (
        <>
          {reasons.length > 0 && (
            <div>
              <h3 className="type-title-sm">{t('reasonCounts')}</h3>
              <ul className="gap-space-2 flex flex-wrap">
                {reasons.map(({ reason, count }) => (
                  <li key={reason}>
                    <Badge kind="neutral">
                      {t('reasonCount', {
                        reason: reasonLabel(reason) ?? t('exclusions.unknown'),
                        n: fmt.number(count),
                      })}
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {query.data.data.length > 0 ? (
            <ul
              aria-label={t('title')}
              className="border-border-subtle bg-surface-raised rounded-medium border"
            >
              {query.data.data.map((row) => (
                <ResponseItem
                  key={rowKey(row)}
                  row={row}
                  role={roleName(row.role)}
                  status={statusText(row.status)}
                  kind={statusKind(row.status)}
                  single={single}
                  mine={Boolean(mine && row.credential?.hash === mine)}
                  reason={
                    cancelled ? null : reasonLabel(row.reason, row.reason_text)
                  }
                />
              ))}
            </ul>
          ) : (
            <p>
              {t(
                query.data.next_cursor
                  ? 'emptyPage'
                  : firstUnfiltered
                    ? 'none'
                    : 'empty',
              )}
            </p>
          )}
          {query.data.unreadable.length > 0 && (
            <section>
              <h3 className="type-title-sm">{t('unreadable')}</h3>
              <ul className="space-y-space-1">
                {query.data.unreadable.map((row) => (
                  <li key={rowKey(row)} className="wrap-anywhere">
                    {reasonLabel(row.reason, row.reason_text)} ·{' '}
                    {row.tx_hash ?? t('slot', { slot: fmt.number(row.slot) })}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(page > 1 || query.data.next_cursor) && (
            <Pagination
              sequential
              page={page}
              pageCount={page + Number(Boolean(query.data.next_cursor))}
              onPageChange={(next) => {
                const cursor = query.data.next_cursor;
                if (next < page) setCursors((value) => value.slice(0, next));
                else if (cursor && next === page + 1)
                  setCursors((value) => [...value, cursor]);
              }}
            />
          )}
        </>
      )}
    </section>
  );
}
