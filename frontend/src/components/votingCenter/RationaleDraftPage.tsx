'use client';

import { BallotChoiceControls } from './BallotChoiceControls';
import { ballotKey, useBallot } from './useBallot';
import { useQueryClient } from '@tanstack/react-query';
import { attachCommitteeRationale } from '@/services/requests/votingCenterBallot';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/context/authContext';
import { RationalePreview } from '@/components/governance/VoteRationale';
import { RationaleNotePicker } from '@/components/votes/RationaleNotePicker';
import { RationaleTextEditor } from '@/components/votes/RationaleTextEditor';
import { Alert } from '@/components/ui/Alert';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { cx } from '@/components/ui/classes';
import {
  CHECKLIST_COMMENT_LIMIT,
  type ChecklistDraft,
} from '@/lib/votingCenter/constitutionChecklist.types';
import { markedChecklistItems } from '@/lib/votingCenter/constitutionChecklist';
import { sameChecklist } from '@/lib/votingCenter/readiness';
import {
  checklistRationale,
  ConstitutionChecklist,
} from './ConstitutionChecklist';
import { RationaleAssist } from './RationaleAssist';
import { ProposalChat } from './ProposalChat';
import { profileLookupId } from '@/lib/profileRoute';
import type { ProfileHosting } from '@/lib/profileHosting';
import {
  rationaleHosting,
  rationalePublicationProblem,
} from '@/lib/rationaleHosting';
import {
  readRationaleDraft,
  saveRationaleDraft,
} from '@/lib/votingCenterRationale';
import {
  RATIONALE_CHARACTER_LIMIT,
  type RationaleDraft,
  type RationaleScope,
} from '@/lib/votingCenterRationale.types';
import { getRationaleNote } from '@/services/requests/getRationaleNotes';
import { publishVotingCenterRationale } from '@/services/requests/publishVotingCenterRationale';
import {
  responseStatus,
  type ActionReview,
} from '@/services/requests/votingCenter';

type Problem =
  | 'empty'
  | 'tooLong'
  | 'checklistComments'
  | 'fileFailed'
  | 'uploadFailed'
  | 'attachmentChanged'
  | 'closed'
  | 'session'
  | 'noteFailed';
const emptyDraft: RationaleDraft = {
  text: '',
  privateSource: false,
  publication: null,
};

const headings = {
  write: 'title',
  review: 'reviewTitle',
  published: 'publishedTitle',
} as const;

function storageMessage(
  saved: boolean | null,
  hasText: boolean,
  onServer: boolean,
) {
  if (onServer && hasText) return 'savedWithBallot';
  if (saved === false) return 'notSaved';
  return saved && hasText ? 'saved' : 'localOnly';
}

export function RationaleDraftPage({
  scope,
  action,
  backHref,
  inDialog,
  onBusyChange,
}: {
  scope: RationaleScope;
  action: Pick<ActionReview, 'action' | 'title' | 'type'> &
    Partial<Pick<ActionReview, 'signals'>>;
  /** Publishing is under way; the dialog must not close and abort it. */
  onBusyChange?: (busy: boolean) => void;
} & (
  | { backHref: string; inDialog?: never }
  /** In a full-width dialog: its own close button leaves, and wide screens get columns. */
  | { backHref?: never; inDialog: true }
)) {
  const t = useTranslations('votingCenter.rationale');
  const wide = Boolean(inDialog);
  const Heading = wide ? 'h2' : 'h1';
  // In the dialog its own close button leaves; the page links back to the action.
  const back = (variant?: 'text') =>
    wide ? null : (
      <Button variant={variant} href={backHref}>
        {t('back')}
      </Button>
    );
  const v = useTranslations('votingCenter');
  const checklist = useTranslations('votingCenter.checklist');
  const n = useTranslations('noteRationale');
  const owner = useTranslations('ownerRationale');
  const auth = useAuth();
  const account = profileLookupId(
    auth.accountInfo?.dRepInfo?.dRepIdBech32 ?? '',
  );
  const canUseNotes = Boolean(
    !scope.role &&
    auth.isAuthenticated &&
    !auth.isAuthenticating &&
    account &&
    account === profileLookupId(scope.credential),
  );
  const noteAuth = useRef(canUseNotes);
  useLayoutEffect(() => {
    noteAuth.current = canUseNotes;
  }, [canUseNotes]);
  const ballot = useBallot(scope.credential, scope.role);
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(
    () => readRationaleDraft(scope) ?? emptyDraft,
  );
  const [saved, setSaved] = useState<boolean | null>(() =>
    draft.text || draft.checklist ? true : null,
  );
  const [stage, setStage] = useState<'write' | 'review' | 'published'>(() =>
    draft.publication ? 'published' : 'write',
  );
  const [prepared, setPrepared] = useState<{
    flow: ProfileHosting;
    text: string;
  } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [pending, setPending] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const publicationStatus = useRef<number | undefined>(undefined);
  const [pickNote, setPickNote] = useState(false);
  const [copied, setCopied] = useState<{ imagesRemoved: number } | null>(null);
  const [ack, setAck] = useState(false);
  const noteButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const problemId = useId();
  const ackId = useId();
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) firstRender.current = false;
    else heading.current?.focus();
  }, [stage]);
  useEffect(() => () => operation.current?.abort(), []);
  useEffect(() => onBusyChange?.(pending), [pending, onBusyChange]);

  const entry = ballot.entries.find(
    (entry) => entry.action === scope.actionRef,
  );
  // The ballot's server draft is the text of record; a local publication of other text is stale.
  const [adopted, setAdopted] = useState(false);
  const [onServer, setOnServer] = useState<boolean | null>(null);
  if (!adopted && ballot.isSuccess) {
    setAdopted(true);
    const server = entry?.rationaleDraft ?? '';
    const serverChecklist = entry?.rationaleChecklist ?? null;
    // Local text the server never confirmed (closed or refreshed mid-save) is newer than the server copy.
    const keepLocal = Boolean(
      draft.unsynced && (draft.text || draft.checklist),
    );
    if (scope.role) {
      const publication = entry?.rationale ?? null;
      setDraft({
        ...draft,
        text: keepLocal ? draft.text : server || draft.text,
        publication,
      });
      setStage(publication ? 'published' : 'write');
    } else if (!keepLocal) {
      let next = draft;
      if (server && server !== draft.text)
        next = { ...next, text: server, publication: null };
      if (serverChecklist && !sameChecklist(serverChecklist, draft.checklist))
        next = {
          ...next,
          checklist: serverChecklist,
          publication:
            checklistRationale(checklist, serverChecklist) ===
            checklistRationale(checklist, draft.checklist)
              ? next.publication
              : null,
        };
      if (next !== draft) {
        setDraft(next);
        setStage(next.publication ? 'published' : 'write');
      }
    }
    if (server) setOnServer(true);
  }
  const serverTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Text typed but not yet sent; closing the dialog or leaving the page sends it at once.
  const unsent = useRef<{
    text: string;
    checklist?: ChecklistDraft | null;
  } | null>(null);
  const sendDraft = useRef(() => {});
  const saveToServer = ballot.saveRationaleDraft;
  useLayoutEffect(() => {
    sendDraft.current = () => {
      clearTimeout(serverTimer.current);
      const pending = unsent.current;
      if (pending === null) return;
      unsent.current = null;
      const { text, checklist } = pending;
      saveToServer(scope.actionRef, text, checklist).then(
        () => {
          setOnServer(true);
          const local = readRationaleDraft(scope);
          if (
            local?.unsynced &&
            local.text === text &&
            (checklist === undefined ||
              sameChecklist(local.checklist, checklist))
          )
            saveRationaleDraft(scope, { ...local, unsynced: undefined });
        },
        () => setOnServer(false),
      );
    };
  });
  // Committee ballots keep only the text; a DRep's checklist travels with it.
  const pushDraft = (text: string, checklist?: ChecklistDraft) => {
    unsent.current = {
      text,
      checklist: scope.role ? undefined : (checklist ?? null),
    };
    clearTimeout(serverTimer.current);
    serverTimer.current = setTimeout(() => sendDraft.current(), 800);
  };
  useEffect(() => {
    const send = () => sendDraft.current();
    window.addEventListener('pagehide', send);
    return () => {
      window.removeEventListener('pagehide', send);
      send();
    };
  }, []);
  useEffect(() => {
    // A draft written before drafts were kept with the ballot moves there once.
    const textBehind =
      draft.text.trim() &&
      draft.text !== (entry?.rationaleDraft ?? '') &&
      (draft.unsynced || (!scope.role && !entry?.rationaleDraft));
    const checklistBehind =
      !scope.role &&
      draft.checklist &&
      !sameChecklist(draft.checklist, entry?.rationaleChecklist) &&
      (draft.unsynced || !entry?.rationaleChecklist);
    if (adopted && entry && (textBehind || checklistBehind))
      pushDraft(draft.text, draft.checklist);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adopted]);

  const store = (value: RationaleDraft) => {
    const changed = Boolean(
      entry &&
      (value.text !== (entry.rationaleDraft ?? '') ||
        (!scope.role &&
          !sameChecklist(value.checklist, entry.rationaleChecklist))),
    );
    const next = { ...value, unsynced: changed || undefined };
    setDraft(next);
    setSaved(saveRationaleDraft(scope, next));
    if (changed) {
      setOnServer(null);
      pushDraft(next.text, next.checklist);
    } else {
      // Back to the server's text: nothing left to send.
      unsent.current = null;
      clearTimeout(serverTimer.current);
    }
    if (
      entry &&
      !scope.role &&
      JSON.stringify(entry.rationale) !== JSON.stringify(next.publication)
    ) {
      ballot.save({
        action: scope.actionRef,
        value: { ...entry, rationale: next.publication },
      });
    }
  };
  const run = async (fn: (signal: AbortSignal) => Promise<void>) => {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setPending(true);
    setProblem(null);
    try {
      await fn(controller.signal);
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  };
  const checklistText = checklistRationale(checklist, draft.checklist);
  const rationaleText = checklistText
    ? `${draft.text.trimEnd()}\n\n${checklistText}`
    : draft.text;
  const changeChecklist = (next: ChecklistDraft) => {
    setProblem(null);
    store({
      ...draft,
      checklist: next,
      publication:
        checklistText === checklistRationale(checklist, next)
          ? draft.publication
          : null,
    });
  };
  const review = () => {
    if (
      draft.checklist?.include &&
      markedChecklistItems(draft.checklist).some(
        ({ comment }) => comment.length > CHECKLIST_COMMENT_LIMIT,
      )
    ) {
      setProblem('checklistComments');
      return;
    }
    if (
      !draft.text.trim() ||
      rationaleText.length > RATIONALE_CHARACTER_LIMIT
    ) {
      setProblem(!draft.text.trim() ? 'empty' : 'tooLong');
      return;
    }
    void run(async (signal) => {
      const next = rationaleHosting(
        rationaleText,
        async (metadataText) => {
          try {
            return await publishVotingCenterRationale(
              scope,
              metadataText,
              operation.current?.signal,
            );
          } catch (error) {
            publicationStatus.current = responseStatus(error);
            throw error;
          }
        },
        () => !signal.aborted,
      );
      await next.prepare();
      if (signal.aborted) return;
      if (!next.snapshot().file) {
        setProblem('fileFailed');
        return;
      }
      setPrepared({ flow: next, text: rationaleText });
      setAck(false);
      setStage('review');
    });
  };
  const publish = () => {
    if (
      !prepared ||
      problem === 'attachmentChanged' ||
      (draft.privateSource && !ack)
    )
      return;
    const { flow } = prepared;
    void run(async (signal) => {
      if (
        scope.role &&
        !flow.anchor() &&
        draft.text !== entry?.rationaleDraft
      ) {
        clearTimeout(serverTimer.current);
        try {
          const current = await ballot.saveRationaleDraft(
            scope.actionRef,
            draft.text,
          );
          if (signal.aborted) return;
          if (
            !current.entries.some(
              (row) => row.action === scope.actionRef && row.inBallot,
            )
          ) {
            setProblem('attachmentChanged');
            return;
          }
          setOnServer(true);
        } catch (error) {
          if (!signal.aborted)
            setProblem(rationalePublicationProblem(responseStatus(error)));
          return;
        }
      }
      publicationStatus.current = undefined;
      await flow.upload();
      if (signal.aborted) return;
      const file = flow.anchor();
      if (!file) {
        setProblem(rationalePublicationProblem(publicationStatus.current));
        return;
      }
      const next = {
        ...draft,
        publication: { url: file.url, hash: file.hash },
      };
      if (scope.role) {
        try {
          const current = await attachCommitteeRationale(
            scope.credential,
            scope.actionRef,
            next.text,
            next.publication,
          );
          const queryKey = ballotKey(scope.credential, scope.role);
          await queryClient.cancelQueries({ queryKey, exact: true });
          queryClient.setQueryData(queryKey, current);
        } catch (error) {
          const status = responseStatus(error);
          if (!signal.aborted)
            setProblem(
              status === 409
                ? 'attachmentChanged'
                : rationalePublicationProblem(status),
            );
          return;
        }
        if (signal.aborted) return;
        const attached = { ...next, unsynced: undefined };
        setDraft(attached);
        setSaved(saveRationaleDraft(scope, attached));
        setOnServer(true);
      } else {
        store(next);
      }
      setStage('published');
    });
  };
  const copy = (id: number) => {
    setPickNote(false);
    void run(async (signal) => {
      try {
        const note = await getRationaleNote(id, signal);
        if (signal.aborted) return;
        if (!noteAuth.current || !note.text.trim()) {
          setProblem('noteFailed');
          return;
        }
        store({
          ...draft,
          text: note.text,
          privateSource: note.sharing !== 'everyone',
          publication: null,
        });
        setCopied({ imagesRemoved: note.imagesRemoved });
      } catch {
        if (!signal.aborted) setProblem('noteFailed');
      }
    });
  };
  const file = prepared?.flow.snapshot().file;
  const invalid = problem === 'empty' || problem === 'tooLong';
  const writingInDialog = wide && stage === 'write';
  const writingTools = stage === 'write' && (
    <>
      <RationaleAssist
        scope={scope}
        resumable={wide}
        actionType={action.type}
        checklist={draft.checklist}
        disabled={pending}
        onSummary={(summary) => {
          setProblem(null);
          store({
            ...draft,
            text: draft.text.trim() ? `${summary}\n\n${draft.text}` : summary,
            publication: null,
          });
        }}
        onChecklist={changeChecklist}
      />
      <ProposalChat
        key={JSON.stringify([
          scope.network,
          scope.role,
          scope.credential,
          scope.actionRef,
        ])}
        scope={scope}
        title={action.title ?? v('review.untitled')}
        resumable={wide}
      />
    </>
  );
  return (
    <div
      className={
        wide
          ? cx(
              'gap-space-6 pb-space-5 grid min-w-0 items-start',
              (action.signals || writingInDialog) &&
                'lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]',
              writingInDialog &&
                'lg:[@media(min-height:42rem)]:h-full lg:[@media(min-height:42rem)]:items-stretch lg:[@media(min-height:42rem)]:pb-0',
            )
          : 'gap-space-6 grid min-w-0 items-start xl:grid-cols-[minmax(0,45rem)_minmax(0,23rem)] xl:justify-between'
      }
    >
      <section className="gap-space-5 flex min-h-0 min-w-0 flex-col">
        <header className="gap-space-2 flex shrink-0 flex-col">
          <Heading
            ref={heading}
            tabIndex={-1}
            className={wide ? 'type-title-md' : 'type-title-xl'}
          >
            {t(headings[stage])}
          </Heading>
          {!wide && (
            <p className="type-body-strong" translate="no" lang="">
              {action.title ?? v('review.untitled')}
            </p>
          )}
        </header>
        {stage === 'write' && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              review();
            }}
            className={cx(
              'flex min-w-0 flex-col',
              wide
                ? 'gap-space-4 min-h-0 lg:[@media(min-height:42rem)]:flex-1'
                : 'gap-space-3',
            )}
          >
            <div
              className={
                wide
                  ? 'gap-space-3 flex min-w-0 shrink-0 flex-col lg:[@media(min-height:42rem)]:max-h-[50dvh] lg:[@media(min-height:42rem)]:overflow-y-auto'
                  : 'contents'
              }
            >
              <fieldset disabled={pending} className="min-w-0">
                <RationaleTextEditor
                  text={draft.text}
                  disabled={pending}
                  invalid={invalid}
                  descriptionId={invalid ? problemId : undefined}
                  onChange={(text) => {
                    setProblem(null);
                    store({
                      ...draft,
                      text,
                      privateSource: Boolean(text) && draft.privateSource,
                      publication: null,
                    });
                  }}
                />
              </fieldset>
              <div className="type-caption text-text-secondary gap-space-2 flex flex-wrap justify-between">
                <p role="status">
                  {t(
                    storageMessage(
                      saved,
                      Boolean(draft.text || draft.checklist),
                      onServer === true,
                    ),
                  )}
                </p>
                <p>
                  {t('counts', {
                    words: rationaleText.trim().split(/\s+/u).filter(Boolean)
                      .length,
                    characters: rationaleText.length,
                    limit: RATIONALE_CHARACTER_LIMIT,
                  })}
                </p>
              </div>
              {copied && (
                <p role="status">
                  {n('unchanged')}{' '}
                  {copied.imagesRemoved > 0 &&
                    n('imagesRemoved', { count: copied.imagesRemoved })}
                </p>
              )}
              {problem && (
                <p id={problemId} role="alert">
                  {problem === 'checklistComments'
                    ? checklist('fixComments')
                    : t(problem)}
                </p>
              )}
              <div className="gap-space-3 flex flex-wrap">
                <OnlineButton type="submit" pending={pending}>
                  {t('review')}
                </OnlineButton>
                {!scope.role && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={pending || (auth.isAuthenticated && !canUseNotes)}
                    onClick={(event) => {
                      if (!auth.isAuthenticated) auth.requestSignIn();
                      else if (canUseNotes) {
                        noteButton.current =
                          event.currentTarget as HTMLButtonElement;
                        setPickNote(true);
                      }
                    }}
                  >
                    {n('useNote')}
                  </Button>
                )}
                {back('text')}
              </div>
              {!scope.role && !canUseNotes && (
                <p className="type-caption text-text-secondary">
                  {t('notesSignIn')}
                </p>
              )}
            </div>
            {/* Let the checklist scroll below the editor without covering focused controls. */}
            <div
              className={
                wide
                  ? 'min-w-0 lg:[@media(min-height:42rem)]:min-h-0 lg:[@media(min-height:42rem)]:overflow-y-auto'
                  : 'contents'
              }
            >
              <ConstitutionChecklist
                type={action.type}
                draft={draft.checklist}
                pending={pending}
                onChange={changeChecklist}
              />
            </div>
          </form>
        )}
        {stage === 'review' && file && prepared && (
          <>
            <blockquote className="border-border-control bg-surface-sunken p-space-4 min-w-0 border-s-4">
              <RationalePreview text={prepared.text} />
            </blockquote>
            <div
              className={
                wide ? 'gap-space-5 flex min-w-0 flex-col' : 'contents'
              }
            >
              <dl className="gap-space-2 flex flex-col">
                <div>
                  <dt className="type-caption-strong">{t('file')}</dt>
                  <dd>
                    {t('fileSize', {
                      bytes: new TextEncoder().encode(file.text).length,
                    })}
                  </dd>
                </div>
                <div>
                  <dt className="type-caption-strong">{t('hash')}</dt>
                  <dd className="type-mono break-all">{file.hash}</dd>
                </div>
              </dl>
              <Alert kind="warning" title={owner('permanent')}>
                {t('permanence')}
              </Alert>
              {draft.privateSource && (
                <div className="gap-space-2 flex flex-col">
                  <p id={ackId}>{t('privateCopy')}</p>
                  <Checkbox
                    label={n('ack')}
                    checked={ack}
                    onCheckedChange={setAck}
                    disabled={pending}
                  />
                </div>
              )}
              {problem && problem !== 'checklistComments' && (
                <p role="alert">{t(problem)}</p>
              )}
              {problem === 'closed' && draft.checklist && (
                <ConstitutionChecklist
                  type={action.type}
                  draft={draft.checklist}
                  closed
                />
              )}
              <div className="gap-space-3 flex flex-wrap">
                <Button
                  pending={pending}
                  pendingLabel={t('publishing')}
                  disabled={
                    problem === 'closed' ||
                    problem === 'attachmentChanged' ||
                    (draft.privateSource && !ack)
                  }
                  aria-describedby={draft.privateSource ? ackId : undefined}
                  onClick={publish}
                >
                  {t('publish')}
                </Button>
                <Button
                  variant="secondary"
                  disabled={
                    pending ||
                    problem === 'closed' ||
                    problem === 'attachmentChanged'
                  }
                  onClick={() => {
                    setProblem(null);
                    setStage('write');
                  }}
                >
                  {t('edit')}
                </Button>
                {!pending && back('text')}
              </div>
            </div>
          </>
        )}
        {stage === 'published' && draft.publication && (
          <>
            <p role="status">{t('published')}</p>
            <dl className="gap-space-2 flex flex-col">
              <div>
                <dt className="type-caption-strong">{t('address')}</dt>
                <dd className="type-mono break-all">{draft.publication.url}</dd>
              </div>
              <div>
                <dt className="type-caption-strong">{t('hash')}</dt>
                <dd className="type-mono break-all">
                  {draft.publication.hash}
                </dd>
              </div>
            </dl>
            {saved === false && <p role="alert">{t('notSaved')}</p>}
            <div className="gap-space-3 flex flex-wrap">
              {back()}
              <Button variant="secondary" onClick={() => setStage('write')}>
                {t('edit')}
              </Button>
            </div>
          </>
        )}
      </section>
      {(action.signals || writingTools) && (
        <div
          className={cx(
            'gap-space-4 flex min-w-0 flex-col',
            writingInDialog
              ? 'min-h-0 lg:[@media(min-height:42rem)]:overflow-y-auto'
              : wide
                ? 'lg:sticky lg:top-0'
                : 'xl:sticky-rail',
          )}
        >
          {action.signals && (
            <section
              aria-label={t('signals')}
              className="border-border-subtle bg-surface-raised rounded-large gap-space-3 p-space-5 flex flex-col border"
            >
              <BallotChoiceControls
                credential={scope.credential}
                action={scope.actionRef}
                rationale={
                  draft.publication ??
                  ballot.entries.find(
                    (entry) => entry.action === scope.actionRef,
                  )?.rationale
                }
              />
              <h2 className="type-title-md">{t('signals')}</h2>
              {action.signals.count ? (
                <>
                  <p>{t('signalCount', { count: action.signals.count })}</p>
                  <dl className="gap-space-3 grid grid-cols-3">
                    {(['yes', 'no', 'abstain'] as const).map((choice) => (
                      <div key={choice}>
                        <dt>{v(`choice.${choice}`)}</dt>
                        <dd>
                          {t('number', {
                            count: action.signals?.[choice] ?? 0,
                          })}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {action.signals.tooClose && <p>{v('tooClose')}</p>}
                </>
              ) : (
                <p>{v('noSignals')}</p>
              )}
            </section>
          )}
          {writingTools}
        </div>
      )}
      {pickNote && canUseNotes && (
        <RationaleNotePicker
          notesOnly
          drepId={scope.credential}
          voteContext={action.title ?? action.action}
          onSelect={copy}
          onClose={() => setPickNote(false)}
          finalFocus={() => noteButton.current}
        />
      )}
    </div>
  );
}
