'use client';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ActivityStakeIdentity } from '@/components/timeline/ActivityHandleIdentity';
import { isLookupIdentifier } from '@/hooks/useVisibleAdaHandle';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import UserMarkdown from '@/components/atoms/UserMarkdown';
import { shortenDRepId } from '@/lib/drepListIdentity';
import { noteAuthorFromDRep } from '@/lib/noteAuthor';
import { getPublicDRep } from '@/services/requests/getPublicDRep';
import { getNoteResponses } from '@/services/requests/noteInteractions';
import type {
  NoteResponse,
  NoteResponsePage,
} from '@/services/requests/noteInteractions.contract';
import { NoteReactions, ReactionButtons } from './NoteReactions';
import { ResponseComposer } from './ResponseComposer';
import { RemoveResponse } from './RemoveResponse';
function flatten(rows: NoteResponse[]): NoteResponse[] {
  return rows.flatMap((row) => [row, ...flatten(row.comments)]);
}
function ResponseRow({
  noteId,
  response,
  rootId,
  reply,
  onSent,
  onRemoved,
  fallbackFocus,
  resolveName,
}: {
  noteId: number;
  response: NoteResponse;
  rootId: number;
  reply: boolean;
  onSent: () => void;
  onRemoved: (id: number) => void;
  fallbackFocus: () => HTMLElement | null;
  resolveName: (claim: {
    id: number;
    voterId: string;
  }) => Promise<string | null>;
}) {
  const t = useTranslations('noteResponses');
  const format = useFormatter();
  const { isAuthenticated, accountInfo, requestSignIn } = useAuth();
  const signedIn = isAuthenticated && sessionGeneration() !== null;
  const [replying, setReplying] = useState(false);
  const [named, setNamed] = useState<{
    id: number;
    voterId: string;
    name: string;
  } | null>(null);
  const claim = response.identity?.claimedProfile;
  useEffect(() => {
    let current = true;
    if (claim)
      void resolveName(claim).then((name) => {
        if (current && name)
          setNamed({ id: claim.id, voterId: claim.voterId, name });
      });
    return () => {
      current = false;
    };
  }, [claim, resolveName]);
  const name =
    claim && named?.id === claim.id && named.voterId === claim.voterId
      ? named.name
      : null;
  const mine = signedIn && response.voter === accountInfo?.stakeKeyBech32;
  return (
    <article
      data-response-id={response.id}
      data-reply={reply || undefined}
      className={`border-border-subtle space-y-space-3 py-space-4 min-w-0 border-t ${reply ? 'ms-space-4 ps-space-4 border-s' : ''}`}
    >
      <header className="gap-space-2 flex min-w-0 flex-wrap items-center">
        {name && (
          <span className="type-label wrap-anywhere" translate="no">
            {name}
          </span>
        )}
        {isLookupIdentifier(response.voter, CONFIGURED_NETWORK) ? (
          <ActivityStakeIdentity
            address={response.voter}
            rowKey={`response:${response.id}`}
          />
        ) : !name ? (
          <span
            className="type-label wrap-anywhere"
            title={response.voter}
            translate="no"
          >
            {shortenDRepId(response.voter)}
          </span>
        ) : null}
        {claim && <Badge kind="neutral">{t('drep')}</Badge>}
        {response.identity?.isAuthor && (
          <Badge kind="neutral">{t('author')}</Badge>
        )}
        {mine && <Badge kind="neutral">{t('you')}</Badge>}
        <time
          className="type-caption text-text-secondary"
          dateTime={response.createdAt}
        >
          {format.dateTime(new Date(response.createdAt), {
            dateStyle: 'medium',
            timeZone: 'UTC',
          })}
        </time>
      </header>
      <div className="type-body-small" translate="no">
        <UserMarkdown source={response.content} uploads={response.uploads} />
      </div>
      <div className="gap-space-2 flex flex-wrap items-start">
        <ReactionButtons
          noteId={noteId}
          parentId={response.id}
          parentEntity="comment"
          reactions={response.reactions}
          onlyLike
        />
        <Button
          variant="text"
          onClick={() => {
            if (!signedIn) requestSignIn();
            else setReplying(true);
          }}
        >
          {t('reply')}
        </Button>
        {mine && (
          <RemoveResponse
            response={response}
            fallbackFocus={fallbackFocus}
            onRemoved={() => onRemoved(response.id)}
          />
        )}
      </div>
      {replying && signedIn && (
        <ResponseComposer
          noteId={noteId}
          replyTo={rootId}
          onCancel={() => setReplying(false)}
          onSent={() => {
            setReplying(false);
            onSent();
          }}
        />
      )}
    </article>
  );
}
export function NoteConversation({ noteId }: { noteId: number }) {
  const t = useTranslations('noteResponses');
  const format = useFormatter();
  const { isAuthenticated, requestSignIn } = useAuth();
  const signedIn = isAuthenticated && sessionGeneration() !== null;
  const [page, setPage] = useState<NoteResponsePage | null>(null);
  // Which request failed decides whether Retry reloads or fetches the next page.
  const [failed, setFailed] = useState<'page' | 'more' | null>(null);
  const [pending, setPending] = useState(true);
  const headingId = useId();
  const [attempt, setAttempt] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const [profileNames] = useState(
    () => new Map<string, Promise<string | null>>(),
  );
  const resolveName = useCallback(
    (claim: { id: number; voterId: string }) => {
      const key = `${claim.id}:${claim.voterId}`;
      let loaded = profileNames.get(key);
      if (!loaded) {
        loaded = getPublicDRep(claim.voterId).then((result) => {
          // A transient failure must not hide the name for the whole conversation.
          if (result.status === 'failed') profileNames.delete(key);
          if (result.status !== 'found') return null;
          const profile = noteAuthorFromDRep(claim.voterId, result.drep);
          return profile?.profileId === claim.id ? profile.name : null;
        });
        profileNames.set(key, loaded);
      }
      return loaded;
    },
    [profileNames],
  );
  const revision = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    getNoteResponses(noteId, 0, abort.signal)
      .then(
        (result) => {
          if (!abort.signal.aborted) setPage(result);
        },
        () => {
          if (!abort.signal.aborted) setFailed('page');
        },
      )
      .finally(() => {
        if (!abort.signal.aborted) setPending(false);
      });
    return () => abort.abort();
  }, [noteId, attempt]);
  const reload = () => {
    revision.current++;
    setFailed(null);
    setPending(true);
    setAttempt((value) => value + 1);
  };
  const sent = () => {
    setAnnouncement(t('sent'));
    reload();
  };
  const more = async () => {
    if (busy.current || pending || !page?.nextOffset) return;
    const expected = revision.current;
    busy.current = true;
    setPending(true);
    setFailed(null);
    try {
      const loaded = await getNoteResponses(noteId, page.nextOffset);
      if (alive.current && revision.current === expected)
        setPage({
          ...loaded,
          comments: [
            ...page.comments,
            ...loaded.comments.filter(
              (row) => !page.comments.some((old) => old.id === row.id),
            ),
          ],
        });
    } catch {
      if (alive.current && revision.current === expected) setFailed('more');
    } finally {
      busy.current = false;
      if (alive.current && revision.current === expected) setPending(false);
    }
  };
  const removed = (id: number) => {
    setPage((current) => {
      if (!current) return current;
      // Server removal takes every descendant; rows arrive parent-first.
      const gone = new Set([id]);
      let count = 0;
      const comments = current.comments
        .filter((root) => {
          if (root.id !== id) return true;
          count += flatten([root]).length;
          return false;
        })
        .map((root) => ({
          ...root,
          comments: flatten(root.comments).filter((child) => {
            if (
              !gone.has(child.id) &&
              !(child.parentEntity === 'comment' && gone.has(child.parentId))
            )
              return true;
            gone.add(child.id);
            count++;
            return false;
          }),
        }));
      // Deletion shifts offset pages; reload before allowing a subsequent page request.
      return {
        ...current,
        comments,
        total: Math.max(0, current.total - count),
        nextOffset: null,
      };
    });
    setAnnouncement(t('removed'));
    reload();
  };
  const displayed = page ? flatten(page.comments).length : 0;
  return (
    <section aria-labelledby={headingId} className="space-y-space-5 min-w-0">
      <NoteReactions noteId={noteId} />
      {!signedIn && (
        <p className="type-body-small text-text-secondary">
          {t('reactionSignIn')}
        </p>
      )}
      <h2
        id={headingId}
        ref={heading}
        tabIndex={-1}
        className="type-title-md outline-none"
      >
        {t('responses', { count: page ? format.number(page.total) : '…' })}
      </h2>
      <p aria-live="polite" className="type-body-small">
        {announcement}
      </p>
      {pending && !page && <p role="status">{t('loading')}</p>}
      {failed && (
        <div className="space-y-space-3">
          <p>{t('loadFailed')}</p>
          <Button
            variant="secondary"
            onClick={() => {
              if (failed === 'more') void more();
              else reload();
            }}
          >
            {t('retry')}
          </Button>
        </div>
      )}
      {page && (
        <>
          <div>
            {page.comments.length === 0 ? (
              <p className="type-body text-text-secondary">
                {t('noResponses')}
              </p>
            ) : (
              page.comments.map((root) => (
                <div key={root.id}>
                  <ResponseRow
                    noteId={noteId}
                    response={root}
                    rootId={root.id}
                    reply={false}
                    onSent={sent}
                    onRemoved={removed}
                    resolveName={resolveName}
                    fallbackFocus={() => heading.current}
                  />
                  {flatten(root.comments).map((child) => (
                    <ResponseRow
                      key={child.id}
                      noteId={noteId}
                      response={child}
                      rootId={root.id}
                      reply
                      onSent={sent}
                      onRemoved={removed}
                      resolveName={resolveName}
                      fallbackFocus={() => heading.current}
                    />
                  ))}
                </div>
              ))
            )}
          </div>
          {page.nextOffset !== null && !failed && (
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => void more()}
            >
              {pending
                ? t('loadingMore')
                : t('more', {
                    count: Math.max(0, page.total - displayed),
                  })}
            </Button>
          )}
        </>
      )}
      {signedIn ? (
        <ResponseComposer noteId={noteId} onSent={sent} />
      ) : (
        <Button variant="secondary" onClick={() => requestSignIn()}>
          {t('signIn')}
        </Button>
      )}
    </section>
  );
}
