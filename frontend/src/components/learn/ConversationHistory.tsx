'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { Alert } from '@/components/ui/Alert';
import { CommentMarkdown } from './CommentMarkdown';
import {
  HISTORY_ID,
  HISTORY_PAGE_SIZE,
  HISTORY_SOURCE,
  HISTORY_TOTAL,
  parseHistoryPage,
  type HistoryPage,
} from '@/lib/cip1694/history';
import './conversation-history.css';

export function ConversationHistory({
  initial,
}: {
  initial: HistoryPage | null;
}) {
  const t = useTranslations('cipHistory');
  const [comments, setComments] = useState(initial?.comments ?? []);
  const [page, setPage] = useState(initial?.page ?? 0);
  const [error, setError] = useState(!initial);
  const inFlight = useRef(false);
  const firstNew = useRef<{ id: string; top: number; left: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    const position = firstNew.current;
    if (!position) return;
    firstNew.current = null;
    // A visible footer can become Chrome's scroll anchor when the list grows.
    const frame = requestAnimationFrame(() => {
      document.getElementById(position.id)?.focus({ preventScroll: true });
      window.scrollTo({
        top: position.top,
        left: position.left,
        behavior: 'instant',
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [comments]);
  const total = HISTORY_TOTAL;
  const remaining = total - comments.length;
  async function next() {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(false);
    try {
      const response = await fetch(`/api/cip1694/history?page=${page + 1}`, {
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error('Archive unavailable');
      const result = parseHistoryPage(await response.json(), page + 1);
      const loaded = new Set(comments.map((comment) => comment.id));
      if (result.comments.some((comment) => loaded.has(comment.id)))
        throw new Error('Repeated archive page');
      firstNew.current = {
        id: `cip-history-${result.comments[0].id}`,
        top: window.scrollY,
        left: window.scrollX,
      };
      setComments((existing) => [...existing, ...result.comments]);
      setPage(result.page);
    } catch {
      setError(true);
    } finally {
      inFlight.current = false;
    }
  }
  return (
    <section
      className="cip-history mt-12 flex min-w-0 flex-col gap-6"
      aria-labelledby={HISTORY_ID}
    >
      <div className="flex flex-wrap items-center gap-3">
        <h2 id={HISTORY_ID} className="type-title-md text-text-primary">
          {t('title')}
        </h2>
        <Badge kind="neutral">{t('closed')}</Badge>
      </div>
      <p className="type-body text-text-secondary">{t('intro')}</p>
      <ol className="flex min-w-0 flex-col gap-4" aria-label={t('comments')}>
        {comments.map((comment) => (
          <li key={comment.id}>
            <article
              id={`cip-history-${comment.id}`}
              tabIndex={-1}
              className="rounded-medium border-border-subtle bg-surface-raised min-w-0 border p-4 md:p-5"
              aria-label={t('commentBy', { author: comment.author })}
            >
              <div className="type-body-small mb-4 flex flex-wrap items-baseline justify-between gap-2">
                {comment.author === '[deleted]' ? (
                  <span className="font-semibold">{t('deleted')}</span>
                ) : (
                  <a
                    className="text-action-primary font-semibold underline"
                    href={`https://github.com/${encodeURIComponent(comment.author)}`}
                    rel="nofollow ugc"
                  >
                    {comment.author}
                  </a>
                )}
                <a
                  className="text-text-secondary underline"
                  href={comment.url}
                  rel="nofollow ugc"
                >
                  <time dateTime={comment.createdAt}>
                    {comment.createdAt.slice(0, 10)} ·{' '}
                    {comment.createdAt.slice(11, 16)} UTC
                  </time>
                </a>
              </div>
              {comment.review ? (
                <p className="type-caption text-text-secondary mb-3 wrap-anywhere">
                  {t('reviewAt', {
                    path: comment.review.path,
                    line:
                      comment.review.line ??
                      comment.review.originalLine ??
                      t('outdated'),
                  })}
                </p>
              ) : null}
              <CommentMarkdown body={comment.body} />
            </article>
          </li>
        ))}
      </ol>
      {error ? (
        <Alert kind="danger" title={t('errorTitle')}>
          {t('errorReason')}
        </Alert>
      ) : null}
      <div className="flex flex-col items-start gap-3">
        {remaining > 0 ? (
          <Button
            variant="secondary"
            pendingAnnouncement={t('loading')}
            onClick={next}
          >
            {page === 0
              ? t('retry')
              : t('next', {
                  count: Math.min(HISTORY_PAGE_SIZE, remaining),
                  total,
                })}{' '}
            {page > 0 ? (
              <span className="type-caption">
                {t('remaining', { count: remaining })}
              </span>
            ) : null}
          </Button>
        ) : (
          <p className="type-body-small text-text-secondary">{t('complete')}</p>
        )}
        <p
          role="status"
          aria-atomic="true"
          className="type-caption text-text-secondary"
        >
          {t('shown', { count: comments.length, total })}
        </p>
        <Link href={HISTORY_SOURCE} external>
          {t('original')}
        </Link>
      </div>
    </section>
  );
}
