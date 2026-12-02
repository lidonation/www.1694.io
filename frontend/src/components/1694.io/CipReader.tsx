// Server component: the document is parsed and rendered on the server only.
import type { ReactNode } from 'react';
import { OriginalLanguageNote } from '@/components/learn/OriginalLanguageNote';
import { WORKSTREAMS_ID } from '@/lib/workstreams/schema.mjs';
import { HISTORY_ID } from '@/lib/cip1694/history';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import {
  LoadingPlaceholder,
  Skeleton,
} from '@/components/ui/LoadingPlaceholder';
import TableOfContents from '@/components/molecules/table-of-contents';
import { CipMarkdown } from '@/components/learn/CipMarkdown';
import { CipRetryButton } from '@/components/1694.io/CipRetryButton';
import {
  CIP_SOURCE,
  contentsHeadings,
  getHeadings,
} from '@/lib/cip1694/markdown';
import type { CipReaderState } from '@/lib/cip1694/types';
import '@/components/learn/cip-reader.css';

function timestamp(value: string) {
  return value.slice(0, 16).replace('T', ' ') + ' UTC';
}

export default function CipReader({
  state,
  history,
  workstreams,
}: {
  state: CipReaderState | { kind: 'loading' };
  history?: ReactNode;
  workstreams?: ReactNode;
}) {
  const t = useTranslations('cipReader');
  const document = state.kind === 'ready' ? state.document : null;
  return (
    <div className="cip-reader">
      <div className="cip-head flex flex-col gap-4">
        <Breadcrumbs
          items={[
            { label: t('home'), href: '/' },
            { label: t('learn') },
            { label: 'CIP-1694' },
          ]}
        />
        <h1 className="type-title-xl text-text-primary">CIP-1694</h1>
        <p
          className="type-body-large text-text-secondary"
          lang={document ? 'en' : undefined}
        >
          {document?.title ?? t('subtitle')}
        </p>
      </div>
      {document ? (
        <aside
          className="cip-source flex flex-col gap-4"
          data-cip-source
          aria-label={t('source')}
        >
          <div className="flex flex-wrap gap-2">
            <Badge kind="neutral">{t('sourceBadge')}</Badge>
            <Badge kind={document.status === 'Active' ? 'success' : 'neutral'}>
              {document.status}
            </Badge>
          </div>
          <dl className="type-body-small">
            <dt className="text-text-secondary">{t('status')}</dt>
            <dd lang="en">{document.status}</dd>
            <dt className="text-text-secondary">{t('created')}</dt>
            <dd>
              <time dateTime={document.created}>{document.created}</time>
            </dd>
            <dt className="text-text-secondary">{t('changed')}</dt>
            <dd>
              <time dateTime={document.changedAt}>
                {timestamp(document.changedAt)}
              </time>
            </dd>
            <dt className="text-text-secondary">{t('commit')}</dt>
            <dd>
              <a
                className="text-action-primary underline"
                href={`https://github.com/cardano-foundation/CIPs/commit/${document.commit}`}
              >
                <code>{document.commit.slice(0, 7)}</code>
              </a>
            </dd>
            <dt className="text-text-secondary">{t('fetched')}</dt>
            <dd>
              <time dateTime={document.fetchedAt}>
                {timestamp(document.fetchedAt)}
              </time>
            </dd>
          </dl>
          <Link href={CIP_SOURCE} external>
            {t('github')}
          </Link>
          <p className="type-caption text-text-secondary">{t('newTab')}</p>
          <OriginalLanguageNote />
        </aside>
      ) : null}
      {document || workstreams || history ? (
        <TableOfContents
          headings={[
            ...(document
              ? contentsHeadings(getHeadings(document.markdown))
              : []),
            ...(workstreams
              ? [{ id: WORKSTREAMS_ID, text: 'Ongoing workstreams', depth: 2 }]
              : []),
            ...(history
              ? [{ id: HISTORY_ID, text: t('history'), depth: 2 }]
              : []),
          ]}
          label={t('contents')}
        />
      ) : null}
      {state.kind === 'loading' ? (
        <div className="cip-contents" aria-hidden="true">
          <Skeleton className="h-64 w-full" />
        </div>
      ) : null}
      <div className="cip-body type-body text-text-primary">
        {state.kind === 'loading' ? (
          <LoadingPlaceholder label={t('loading')}>
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-80 w-full" />
          </LoadingPlaceholder>
        ) : null}
        {state.kind === 'error' ? (
          <div className="flex flex-col items-start gap-4">
            <Alert kind="danger" title={t('errorTitle')}>
              {t('errorReason')}
            </Alert>
            <div className="flex flex-wrap gap-3">
              <CipRetryButton label={t('retry')} />
              <Button href={CIP_SOURCE} external variant="secondary">
                {t('github')}
              </Button>
            </div>
          </div>
        ) : null}
        {state.kind === 'ready' ? (
          <>
            {state.stale ? (
              <div className="mb-6">
                <Alert kind="warning" title={t('savedTitle')}>
                  {t('savedReason')}
                </Alert>
              </div>
            ) : null}
            <CipMarkdown
              markdown={state.document.markdown}
              commit={state.document.commit}
            />
          </>
        ) : null}
        {workstreams}
        {history}
      </div>
    </div>
  );
}
