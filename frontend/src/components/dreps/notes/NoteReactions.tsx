'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Toggle } from '@ui-sdk/react/toggle';
import { useAuth } from '@/context/authContext';
import { sessionGeneration } from '@/auth/sessionState';
import { summarizeReactions } from '@/lib/reactions';
import { Icon } from '@/components/ui/Icon';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import {
  getNoteReactions,
  setNoteReaction,
} from '@/services/requests/noteInteractions';
import {
  noteReactionKinds,
  type NoteReaction,
  type NoteReactionKind,
} from '@/services/requests/noteInteractions.contract';
const icons = {
  like: 'heart',
  thumbsup: 'thumbs-up',
  thumbsdown: 'thumbs-down',
  rocket: 'rocket',
} as const;

export function ReactionButtons({
  noteId,
  parentId,
  parentEntity,
  reactions,
  onlyLike = false,
}: {
  noteId: number;
  parentId: number;
  parentEntity: 'note' | 'comment';
  reactions: NoteReaction[];
  onlyLike?: boolean;
}) {
  const t = useTranslations('noteResponses');
  const format = useFormatter();
  const {
    isAuthenticated,
    accountInfo,
    requestSignIn,
    pendingIntent,
    takeIntent,
  } = useAuth();
  const signedIn = isAuthenticated && sessionGeneration() !== null;
  const currentVoter = signedIn ? accountInfo?.stakeKeyBech32 : undefined;
  const source = useMemo(
    () => summarizeReactions(reactions, currentVoter),
    [reactions, currentVoter],
  );
  const [state, setState] = useState(source);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const alive = useRef(true);
  const [previousSource, setPreviousSource] = useState(source);
  if (previousSource !== source) {
    setPreviousSource(source);
    setState(source);
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const change = async (kind: NoteReactionKind, pressed: boolean) => {
    if (busy.current || !signedIn || !!state.mine[kind] === pressed) return;
    busy.current = true;
    setPending(true);
    setFailed(false);
    const previous = state;
    setState({
      mine: { ...state.mine, [kind]: pressed },
      counts: {
        ...state.counts,
        [kind]: Math.max(0, state.counts[kind] + (pressed ? 1 : -1)),
      },
    });
    try {
      await setNoteReaction(parentId, parentEntity, kind, pressed);
    } catch {
      if (alive.current) {
        setState(previous);
        setFailed(true);
      }
    } finally {
      busy.current = false;
      if (alive.current) setPending(false);
    }
  };
  useEffect(() => {
    if (
      !signedIn ||
      pendingIntent?.kind !== 'note-reaction' ||
      pendingIntent.noteId !== noteId ||
      pendingIntent.parentId !== parentId ||
      pendingIntent.parentEntity !== parentEntity
    )
      return;
    const intent = takeIntent('note-reaction');
    if (intent?.kind === 'note-reaction') void change(intent.reaction, true);
  });
  return (
    <div className="space-y-space-2">
      <div className="gap-space-2 flex flex-wrap">
        {(onlyLike ? (['like'] as const) : noteReactionKinds).map((kind) => (
          <Toggle
            key={kind}
            pressed={!!state.mine[kind]}
            disabled={pending}
            aria-label={t('reactionLabel', {
              kind: t(kind),
              count: format.number(state.counts[kind]),
            })}
            onPressedChange={(pressed, details) => {
              if (!signedIn) {
                details.cancel();
                requestSignIn({
                  kind: 'note-reaction',
                  noteId,
                  parentId,
                  parentEntity,
                  reaction: kind,
                });
                return;
              }
              void change(kind, pressed);
            }}
            className={cx(
              'type-label border-border-control bg-surface-raised text-text-primary rounded-pill ui-hover:bg-surface-sunken data-pressed:border-action-primary data-pressed:bg-action-primary/15 data-pressed:ring-action-primary gap-space-2 px-space-4 inline-flex min-h-11 shrink-0 items-center border data-disabled:cursor-progress data-pressed:ring-1',
              focusRing,
            )}
          >
            <Icon name={icons[kind]} size={20} />
            <span>{format.number(state.counts[kind])}</span>
          </Toggle>
        ))}
      </div>
      <p aria-live="polite" className="type-body-small text-status-danger">
        {failed ? t('reactionFailed') : null}
      </p>
    </div>
  );
}
export function NoteReactions({ noteId }: { noteId: number }) {
  const t = useTranslations('noteResponses');
  const [reactions, setReactions] = useState<NoteReaction[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    getNoteReactions(noteId, abort.signal).then(
      (result) => {
        if (!abort.signal.aborted) setReactions(result);
      },
      () => {
        if (!abort.signal.aborted) setFailed(true);
      },
    );
    return () => abort.abort();
  }, [noteId, attempt]);
  if (failed)
    return (
      <div className="space-y-space-2">
        <p>{t('reactionsFailed')}</p>
        <Button
          variant="secondary"
          onClick={() => {
            setFailed(false);
            setAttempt((value) => value + 1);
          }}
        >
          {t('retry')}
        </Button>
      </div>
    );
  if (!reactions) return <p role="status">{t('reactionsLoading')}</p>;
  return (
    <ReactionButtons
      noteId={noteId}
      parentId={noteId}
      parentEntity="note"
      reactions={reactions}
    />
  );
}
