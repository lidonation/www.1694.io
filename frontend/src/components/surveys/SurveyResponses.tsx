'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFormatter, useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Link } from '@/components/ui/Link';
import { Pagination } from '@/components/ui/Pagination';
import { SelectButton } from '@/components/ui/SelectButton';
import { StatePanel } from '@/components/ui/StatePanel';
import { Table, type TableColumn } from '@/components/ui/Table';
import { actionAnchorLink } from '@/lib/governanceActionAnchor';
import {
  getSurveyResponses,
  responseStatuses,
  surveyCsvHref,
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
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      <Link href={href('responses')} external>
        {t('responsesCsv')}
      </Link>
      {tally && (
        <Link href={href('tally')} external>
          {t('tallyCsv')}
        </Link>
      )}
    </div>
  );
}

const kinds = ['role', 'status', 'reason'] as const;
const canPollReceipt = (until: number) => Date.now() < until;
const rowKey = (
  row: Pick<ResponseRow, 'slot' | 'tx_index' | 'response_index'>,
) => `${row.slot}:${row.tx_index}:${row.response_index}`;

export function SurveyResponses({
  survey,
  revealDate,
  cancelled = false,
  receipt,
  onIndexed,
}: {
  survey: Ref;
  revealDate?: Date | null;
  cancelled?: boolean;
  receipt?: { hash: string; pollUntil: number; indexed: boolean };
  onIndexed?: (hash: string) => void;
}) {
  const t = useTranslations('surveyResponses');
  const details = useTranslations('surveyDetail');
  const fmt = useFormatter();
  const answer = useTranslations('surveyDetail.answerSubmission');
  const receiptHeading = useRef<HTMLSpanElement>(null);
  const receiptHash = receipt?.hash;
  const queryClient = useQueryClient();
  useEffect(() => {
    if (receiptHash) receiptHeading.current?.focus();
  }, [receiptHash]);
  const [filters, setFilters] = useState<
    Partial<Record<(typeof kinds)[number], string>>
  >({});
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const page = cursors.length;
  const after = cursors.at(-1);
  const firstUnfiltered = !after && !Object.values(filters).some(Boolean);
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
  const columns: TableColumn<ResponseRow>[] = [
    {
      key: 'credential',
      header: t('credential'),
      cell: ({ credential, credential_name }) =>
        credential && (
          <div className="max-w-48 min-w-0">
            {credential_name && (
              <p className="font-medium wrap-anywhere">{credential_name}</p>
            )}
            <p className="font-mono break-all">{credential.hash}</p>
          </div>
        ),
      fallback: '—',
    },
    { key: 'role', header: t('role'), cell: ({ role }) => roleName(role) },
    {
      key: 'when',
      header: t('when'),
      cell: ({ epoch, slot }) =>
        epoch === null
          ? t('slot', { slot: fmt.number(slot) })
          : t('epochSlot', {
              epoch: fmt.number(epoch),
              slot: fmt.number(slot),
            }),
    },
    {
      key: 'status',
      header: t('status'),
      cell: ({ status, reason, reason_text }) =>
        cancelled ? (
          <Badge kind="warning">{t('surveyCancelled')}</Badge>
        ) : (
          <div className="space-y-1">
            <Badge
              kind={
                status === 'counted'
                  ? 'success'
                  : status === 'sealed'
                    ? 'info'
                    : status === 'replaced'
                      ? 'neutral'
                      : 'warning'
              }
            >
              {status === 'sealed' && revealDate
                ? t('sealedUntil', {
                    date: fmt.dateTime(revealDate, {
                      dateStyle: 'medium',
                      timeZone: 'UTC',
                    }),
                  })
                : t(`statuses.${status}`)}
            </Badge>
            {(reason || reason_text) && (
              <p>{reasonLabel(reason, reason_text)}</p>
            )}
          </div>
        ),
    },
    {
      key: 'answer',
      header: t('answer'),
      cell: ({ answers }) =>
        answers?.length ? (
          <ul className="max-w-48 min-w-0 space-y-1 wrap-anywhere">
            {answers.slice(0, 3).map(({ question, text }, i) => (
              <li key={`${question}:${i}`}>
                {t('answerItem', {
                  question: question + 1,
                  text: text.slice(0, 120) + (text.length > 120 ? '…' : ''),
                })}
              </li>
            ))}
            {answers.length > 3 && (
              <li>{t('moreAnswers', { n: answers.length - 3 })}</li>
            )}
          </ul>
        ) : null,
      fallback: '—',
    },
    {
      key: 'rationale',
      header: t('rationale'),
      cell: ({ rationale }) => {
        const link = actionAnchorLink(rationale?.url ?? null);
        return (
          link && (
            <Link href={link.href} external>
              {t('openRationale')}
            </Link>
          )
        );
      },
      fallback: '—',
    },
  ];
  return (
    <section className="min-w-0 space-y-4" aria-label={t('title')}>
      {receipt && (
        <>
          <Alert kind="success" title={answer('chainConfirmed')}>
            <span className="block" ref={receiptHeading} tabIndex={-1}>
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
      <SurveyCsvLinks survey={survey} />
      <div className="flex flex-wrap items-end gap-2">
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
              <ul className="flex flex-wrap gap-2">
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
            <Table
              caption={t('title')}
              // The enclosing responses section is already this landmark.
              scrollRegion={false}
              tableFrom="md"
              rows={query.data.data}
              columns={columns}
              getRowKey={rowKey}
            />
          ) : (
            <p>{t(query.data.next_cursor ? 'emptyPage' : 'empty')}</p>
          )}
          {query.data.unreadable.length > 0 && (
            <section>
              <h3 className="type-title-sm">{t('unreadable')}</h3>
              <ul className="space-y-1">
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
