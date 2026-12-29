'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Link } from '@/components/ui/Link';
import { Alert } from '@/components/ui/Alert';
import { CommentMarkdown } from './CommentMarkdown';
import { ConversationHistoryFrame } from './ConversationHistoryFrame';
import {
  HISTORY_PAGE_SIZE,
  HISTORY_SOURCE,
  HISTORY_TOTAL,
  historyAuthor,
  parseHistoryPage,
  type HistoryComment,
  type HistoryPage,
} from '@/lib/cip1694/history';

function CommentAuthor({ comment }: { comment: HistoryComment }) {
  const t = useTranslations('cipHistory');
  const author = historyAuthor(comment);
  if (!author) return <span className="font-semibold">{t('deleted')}</span>;
  return (
    <a
      className="text-action-primary font-semibold underline"
      href={author.url}
      rel="nofollow ugc"
    >
      {author.name}
    </a>
  );
}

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
    <ConversationHistoryFrame>
      <p className="type-body text-text-secondary">{t('intro')}</p>
      <ol
        className="gap-space-4 flex min-w-0 flex-col"
        aria-label={t('comments')}
      >
        {comments.map((comment) => (
          <li key={comment.id}>
            <article
              id={`cip-history-${comment.id}`}
              tabIndex={-1}
              className="rounded-medium border-border-subtle bg-surface-raised p-space-4 md:p-space-5 min-w-0 border"
              aria-label={t('commentBy', {
                author: historyAuthor(comment)?.name ?? t('deleted'),
              })}
            >
              <div className="type-body-small mb-space-4 gap-space-2 flex flex-wrap items-baseline justify-between">
                <CommentAuthor comment={comment} />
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
                <p className="type-caption text-text-secondary mb-space-3 wrap-anywhere">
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
      <div className="gap-space-3 flex flex-col items-start">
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
    </ConversationHistoryFrame>
  );
}
