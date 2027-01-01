// Server component: the document is parsed and rendered on the server only.
import { PlaceholderPanel } from '@/components/ui/ShapedLoader';
import type { ReactNode } from 'react';
import { OriginalLanguageNote } from '@/components/learn/OriginalLanguageNote';
import { TREASURY_APPROVAL_ID } from '@/components/learn/TreasuryApproval';
import { WORKSTREAMS_ID } from '@/lib/workstreams/schema.mjs';
import { HISTORY_ID } from '@/lib/cip1694/history';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { ReaderFrame } from '@/components/learn/ReaderFrame';
import { learnTrail } from '@/lib/pageTrails';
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
  CIP_NAME,
  CIP_SOURCE,
  contentsHeadings,
  getHeadings,
} from '@/lib/cip1694/markdown';
import type { CipReaderState } from '@/lib/cip1694/types';

function timestamp(value: string) {
  return value.slice(0, 16).replace('T', ' ') + ' UTC';
}

export default function CipReader({
  state,
  history,
  treasury,
  workstreams,
}: {
  state: CipReaderState | { kind: 'loading' };
  history?: ReactNode;
  /** How treasury payments were approved before and after the CIP. */
  treasury?: ReactNode;
  workstreams?: ReactNode;
}) {
  const t = useTranslations('cipReader');
  const learn = useTranslations('learn');
  const document = state.kind === 'ready' ? state.document : null;
  return (
    <ReaderFrame
      title={CIP_NAME}
      lead={document?.title ?? t('subtitle')}
      leadLang={document ? 'en' : undefined}
      breadcrumbs={learnTrail(t('home'), t('learn'), CIP_NAME)}
      source={
        document ? (
          <aside
            className="cip-source gap-space-4 flex flex-col"
            data-cip-source
            aria-label={t('source')}
          >
            <div className="gap-space-2 flex flex-wrap">
              <Badge kind="neutral">{t('sourceBadge')}</Badge>
              <Badge
                kind={document.status === 'Active' ? 'success' : 'neutral'}
              >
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
        ) : null
      }
      contents={
        document || treasury || workstreams || history ? (
          <TableOfContents
            headings={[
              ...(document
                ? contentsHeadings(getHeadings(document.markdown))
                : []),
              ...(treasury
                ? [
                    {
                      id: TREASURY_APPROVAL_ID,
                      text: learn('treasury.title'),
                      depth: 2,
                    },
                  ]
                : []),
              ...(workstreams
                ? [
                    {
                      id: WORKSTREAMS_ID,
                      text: 'Ongoing workstreams',
                      depth: 2,
                    },
                  ]
                : []),
              ...(history
                ? [{ id: HISTORY_ID, text: t('history'), depth: 2 }]
                : []),
            ]}
            label={t('contents')}
          />
        ) : state.kind === 'loading' ? (
          <div className="cip-contents" aria-hidden="true">
            <Skeleton className="h-64 w-full" />
          </div>
        ) : null
      }
    >
      {state.kind === 'loading' ? (
        <LoadingPlaceholder label={t('loading')}>
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-6 w-2/3" />
          <PlaceholderPanel className="min-h-40" />
          <PlaceholderPanel className="min-h-40" />
        </LoadingPlaceholder>
      ) : null}
      {state.kind === 'error' ? (
        <div className="gap-space-4 flex flex-col items-start">
          <Alert kind="danger" title={t('errorTitle')}>
            {t('errorReason')}
          </Alert>
          <div className="gap-space-3 flex flex-wrap">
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
            <div className="mb-space-5">
              <Alert kind="warning" title={t('savedTitle')}>
                {t('savedReason')}
              </Alert>
            </div>
          ) : null}
          <div data-content-reveal>
            <CipMarkdown
              markdown={state.document.markdown}
              commit={state.document.commit}
            />
          </div>
        </>
      ) : null}
      {treasury}
      {workstreams}
      {history}
    </ReaderFrame>
  );
}
