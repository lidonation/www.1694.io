'use client';
import { useRef, useState } from 'react';
import { useFormatter } from 'next-intl';
import { useGetDRepRegistrationQuery } from '@/hooks/useGetDRepRegistrationQuery';
import { Button } from '@/components/ui/Button';
import UserMarkdown from '@/components/atoms/UserMarkdown';
import { commentThreads, type ProposalComment } from '@/lib/proposalComments';
import {
  ProposalCommentComposer,
  type CommentActions,
} from './ProposalCommentComposer';
import { useCommentTranslations } from './useCommentTranslations';

export function ProposalCommentList({
  comments,
  total = comments.length,
  loaded = true,
  viewerUsername,
  viewer,
  upload,
  onPublish,
  onSignIn,
  draftScope,
  closed = false,
  onSessionSignIn,
  unavailable,
  loading,
  onRetry,
  permissionUnavailable,
}: {
  comments: ProposalComment[];
  total?: number;
  loaded?: boolean;
  viewerUsername?: string | null;
  closed?: boolean;
  onSessionSignIn?: () => void;
  unavailable?: boolean;
  loading?: boolean;
  onRetry?: () => unknown;
  permissionUnavailable?: boolean;
} & Partial<CommentActions>) {
  const t = useCommentTranslations();
  const format = useFormatter();
  const [shown, setShown] = useState(5);
  const [replying, setReplying] = useState<string | null>(null);
  const [published, setPublished] = useState(false);
  const trigger = useRef<HTMLElement | null>(null);
  const threads = commentThreads(comments);
  const identity = viewer?.username ?? viewerUsername;
  const actions =
    viewer && upload && onPublish && onSignIn
      ? { viewer, upload, onPublish, onSignIn, draftScope }
      : null;
  const canReply = !!actions && !closed;
  const closeReply = () => {
    setReplying(null);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  const item = (
    comment: ProposalComment,
    parentId: string,
    completeThread: boolean,
  ) => {
    const a = comment.attributes;
    return (
      <article
        className="space-y-space-2 min-w-0 wrap-anywhere"
        data-comment-id={comment.id}
      >
        <header className="gap-x-space-3 gap-y-space-1 flex flex-wrap items-baseline">
          <span className="type-label" translate="no">
            {a.user_govtool_username
              ? `@${a.user_govtool_username}`
              : t('unknownAuthor')}
          </span>
          {a.drep_id && <CommentDrepBadge id={a.drep_id} />}
          {!!identity && a.user_govtool_username === identity && (
            <span className="type-caption text-text-secondary">{t('you')}</span>
          )}
          <time
            dateTime={a.createdAt}
            className="type-caption text-text-secondary"
          >
            {format.dateTime(new Date(a.createdAt), { dateStyle: 'medium' })}
          </time>
        </header>
        <div translate="no">
          <UserMarkdown source={a.comment_text} uploads={a.uploads} />
        </div>
        {canReply && completeThread && (
          <Button
            variant="text"
            onClick={(event) => {
              trigger.current = event.currentTarget;
              setReplying(parentId);
            }}
          >
            {t('reply')}
          </Button>
        )}
      </article>
    );
  };
  return (
    <section
      className="space-y-space-6 text-text-primary"
      data-slot="proposal-comments"
    >
      <h2 className="type-title-md">
        {loaded && !closed ? t('title', { count: total }) : t('titleUncounted')}
      </h2>
      <p aria-live="polite" className="type-body-small">
        {published ? t('published') : null}
      </p>
      {closed ? (
        <p className="type-body-small text-text-secondary">
          {t('archivedUnavailable')}
        </p>
      ) : (
        <>
          {loading && <p>{t('loading')}</p>}
          {!loading && unavailable && (
            <div className="space-y-space-2">
              <p>{t('loadFailed')}</p>
              {onRetry && (
                <Button variant="secondary" onClick={() => void onRetry()}>
                  {t('retry')}
                </Button>
              )}
            </div>
          )}
          {!loading && !unavailable && (
            <>
              {threads.length === 0 && (
                <p className="type-body text-text-secondary">{t('empty')}</p>
              )}
              <ol className="space-y-space-6">
                {threads.slice(0, shown).map(({ comment, replies }) => (
                  <li
                    key={comment.id}
                    className="space-y-space-4 border-border-subtle pb-space-6 border-b"
                  >
                    {item(
                      comment,
                      comment.id,
                      !comment.attributes.comment_parent_id,
                    )}
                    {!!replies.length && (
                      <ol className="space-y-space-4 border-border-subtle ms-space-4 ps-space-4 border-s">
                        {replies.map((reply) => (
                          <li key={reply.id}>
                            {item(
                              reply,
                              comment.id,
                              !comment.attributes.comment_parent_id,
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                    {replying === comment.id && actions && (
                      <div className="space-y-space-3 ms-space-4">
                        <p className="type-label">
                          {t('replyTo', {
                            username:
                              comment.attributes.user_govtool_username ??
                              t('unknownAuthor'),
                          })}
                        </p>
                        <ProposalCommentComposer
                          key={comment.id}
                          {...actions}
                          parentId={comment.id}
                          onCancel={closeReply}
                          onPublished={() => {
                            setPublished(true);
                            closeReply();
                          }}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              {shown < threads.length && (
                <Button
                  variant="text"
                  onClick={() => setShown((value) => value + 5)}
                >
                  {t('more', { count: threads.length - shown })}
                </Button>
              )}
              {total > comments.length && (
                <p className="type-body-small text-text-secondary">
                  {t('partial', { loaded: comments.length, total })}
                </p>
              )}
            </>
          )}
          {permissionUnavailable && (
            <p className="type-body-small text-text-secondary">
              {t('unavailable')}
            </p>
          )}
          {onSessionSignIn ? (
            <div className="space-y-space-3">
              <p className="type-body-small text-text-secondary">
                {t('destination')}
              </p>
              <Button variant="secondary" onClick={onSessionSignIn}>
                {t('signIn')}
              </Button>
            </div>
          ) : (
            actions && (
              <ProposalCommentComposer
                {...actions}
                onPublished={() => setPublished(false)}
              />
            )
          )}
        </>
      )}
    </section>
  );
}

// A supplied DRep id alone is not proof of current registration.
function CommentDrepBadge({ id }: { id: string }) {
  const { registration } = useGetDRepRegistrationQuery(id);
  const t = useCommentTranslations();
  return registration?.registered ? (
    <span className="type-caption rounded-pill bg-surface-sunken px-space-2">
      {t('drep')}
    </span>
  ) : null;
}
