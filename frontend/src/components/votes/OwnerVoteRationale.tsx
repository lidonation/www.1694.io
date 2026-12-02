'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useId,
} from 'react';
import { useTranslations } from 'next-intl';
import { Field, FieldLabel, FieldDescription } from '@ui-sdk/react/field';
import { Textarea } from '@ui-sdk/react/textarea';
import { onSessionEnded, sessionGeneration } from '@/auth/sessionState';
import { useAuth } from '@/context/authContext';
import { useWallet } from '@/context/globalContext';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { useExternalLinks } from '@/hooks/useExternalLinks';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { ExplorerLink, ExternalLink } from '@/components/ui/ExternalLink';
import { inputBase } from '@/components/ui/classes';
import { RationalePreview } from '@/components/governance/VoteRationale';
import { ProfileHostingView } from '@/components/profile/ProfileHostingView';
import { ProfileHosting } from '@/lib/profileHosting';
import type { ProfileSigningAnchor } from '@/lib/profileHosting.types';
import { getProfileLimits } from '@/lib/profileLimits';
import { profileLookupId } from '@/lib/profileRoute';
import { draftOwner } from '@/lib/accountDrafts';
import { CIP_100, createDRepVoteContext } from '@/lib/drepActions/voteContext';
import { getJSONLDFromData } from '@/lib/metadataProcessor';
import {
  withProfileSigningLock,
  PROFILE_CONFIRMATION_WINDOW,
} from '@/lib/profileOperation';
import { TRANSACTION_CANCELLED } from '@/lib/transactionReview';
import {
  rationaleEligibility,
  rationaleVoteKey,
  readRationaleReceipt,
  writeRationaleReceipt,
  type RationaleChoice,
  type RationaleBlock,
  type RationaleReceipt,
} from '@/lib/voteRationale';
import { verifyOwnership } from '@/services/requests/verifyOwnership';
import { locateDRepGovAction } from '@/services/requests/getDRepGovActionsVotes';
import { postPreparedProfileMetadata } from '@/services/requests/postPreparedProfileMetadata';
import { postMetadata } from '@/services/requests/postMetadata';
import { checkTxExists } from '@/services/requests/checkTxExists';
import getEpochParams from '@/services/requests/getEpochParams';
import {
  CONFIGURED_NETWORK_ID,
  CONFIGURED_NETWORK_NAME,
} from '@/constants/urls';
import type { DRepGovActionVote } from '../../../types/drep-votes';
import { RationaleNotePicker } from './RationaleNotePicker';
import { Checkbox } from '@/components/ui/Checkbox';
import { getRationaleNote } from '@/services/requests/getRationaleNotes';
import type { RationaleNoteSource } from '@/lib/noteRationale.types';
import { AuthMethod } from '../../../types/auth';

export function VotesOwnerBand({ drepId }: { drepId: string }) {
  const { isOwner } = useProfileOwnership(drepId);
  const { link } = useExternalLinks();
  const t = useTranslations('ownerRationale');
  if (!isOwner) return null;
  return (
    <div className="border-border-subtle bg-surface-sunken rounded-large flex flex-wrap items-center justify-between gap-3 border p-4">
      <p className="type-body-strong">{t('votingElsewhere')}</p>
      <ExternalLink handoff={link('govtoolHome')} label={t('govtool')} />
    </div>
  );
}

export function VoteRationaleEntry({
  drepId,
  action,
  available = true,
}: {
  drepId: string;
  action: DRepGovActionVote;
  available?: boolean;
}) {
  const { isOwner } = useProfileOwnership(drepId);
  const auth = useAuth();
  const t = useTranslations('ownerRationale');
  const [session, setSession] = useState<{ key: string; stake: string } | null>(
    null,
  );
  const open = !!session;
  const [receipt, setReceipt] = useState<RationaleReceipt | null>(null);
  const [storageFailed, setStorageFailed] = useState(false);
  const origin = useRef<HTMLElement | null>(null);
  const stake = auth.accountInfo?.stakeKeyBech32 ?? '';
  const priorStake = useRef(stake);
  useEffect(() => {
    if (stake && priorStake.current && stake !== priorStake.current)
      setSession(null);
    if (stake) priorStake.current = stake;
  }, [stake]);
  const key = rationaleVoteKey(
    {
      drepId: profileLookupId(drepId) ?? drepId,
      stakeAddress: stake,
      network: CONFIGURED_NETWORK_ID,
    },
    action,
  );
  useEffect(() => {
    const read = () => {
      try {
        setReceipt(readRationaleReceipt(key));
        setStorageFailed(false);
      } catch {
        setStorageFailed(true);
      }
    };
    read();
    window.addEventListener('vote-rationale', read);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener('vote-rationale', read);
      window.removeEventListener('storage', read);
    };
  }, [key]);
  // Published stands in for the chain anchor only until the synced anchor arrives.
  const retired =
    !open && receipt?.state === 'published' && action.rationale != null;
  useEffect(() => {
    if (!retired) return;
    try {
      writeRationaleReceipt(key, null);
    } catch {
      /* Storage may be unavailable; the synced anchor already hides the entry. */
    }
  }, [retired, key]);
  const block = rationaleEligibility(action, isOwner && auth.isAuthenticated);
  if (retired) return null;
  if (
    !open &&
    ((!available && !receipt) || (block && block !== 'identity' && !receipt))
  )
    return null;
  return (
    <>
      <Button
        variant="secondary"
        disabled={storageFailed || (!available && !receipt)}
        onClick={(event) => {
          origin.current = event.currentTarget;
          setSession({ key, stake });
        }}
      >
        {t(receipt ? 'status' : 'add')}
      </Button>
      {storageFailed && <p>{t('storageFailed')}</p>}
      {session && (
        <RationaleDialog
          key={session.key}
          drepId={drepId}
          action={action}
          receiptKey={session.key}
          initialReceipt={receipt}
          stake={session.stake}
          finalFocus={() => origin.current}
          onClose={() => setSession(null)}
        />
      )}
    </>
  );
}

type Stage =
  | 'source'
  | 'copying'
  | 'checking'
  | 'write'
  | 'review'
  | 'hosting'
  | 'waiting'
  | 'submitted'
  | 'timedOut'
  | 'published'
  | 'session';
export function RationaleDialog({
  drepId,
  action,
  receiptKey,
  initialReceipt,
  stake,
  onClose,
  finalFocus,
  initialNoteId,
  initialNoteTitle,
}: {
  drepId: string;
  action: DRepGovActionVote;
  receiptKey: string;
  initialReceipt: RationaleReceipt | null;
  stake: string;
  onClose: () => void;
  finalFocus: () => HTMLElement | null;
  initialNoteId?: number;
  initialNoteTitle?: string;
}) {
  const auth = useAuth();
  const wallet = useWallet();
  const t = useTranslations('ownerRationale');
  const votes = useTranslations('governanceReference');
  const h = useTranslations('profileHosting');
  const [savedStage, setStage] = useState<Stage>(
    initialReceipt?.state ?? 'checking',
  );
  const [text, setText] = useState('');
  const n = useTranslations('noteRationale');
  const hint = useId();
  const [source, setSource] = useState<RationaleNoteSource | null>(null);
  const [acknowledged, setAcknowledged] = useState(false);
  const [copyError, setCopyError] = useState<'failed' | 'gone' | null>(null);
  const [copyId, setCopyId] = useState(initialNoteId);
  const [copyTitle, setCopyTitle] = useState(initialNoteTitle ?? '');
  const [expanded, setExpanded] = useState(false);
  const copying = useRef<AbortController | null>(null);
  const requiresAcknowledgement = !!source && source.sharing !== 'everyone';
  const copy = async (id: number, title = copyTitle) => {
    setCopyTitle(title);
    setFlow(null);
    setAnchor(null);
    setProblem(null);
    copying.current?.abort();
    const controller = new AbortController();
    copying.current = controller;
    setCopyId(id);
    setSource(null);
    setText('');
    setAcknowledged(false);
    setCopyError(null);
    setStage('copying');
    try {
      const note = await getRationaleNote(id, controller.signal);
      if (controller.signal.aborted || !current()) return;
      setSource(note);
      setText(note.text);
      setExpanded(false);
      setStage('review');
    } catch (error) {
      if (controller.signal.aborted) return;
      setCopyError(
        (error as { response?: { status?: number } })?.response?.status === 404
          ? 'gone'
          : 'failed',
      );
    }
  };
  useEffect(() => () => copying.current?.abort(), []);
  const [vote, setVote] = useState(action);
  const [problem, setProblem] = useState<
    RationaleBlock | 'failed' | 'changed' | 'declined' | null
  >(null);
  const [discard, setDiscard] = useState(false);
  const [flow, setFlow] = useState<ProfileHosting | null>(null);
  const [anchor, setAnchor] = useState<ProfileSigningAnchor | null>(null);
  const [receipt, setReceipt] = useState(initialReceipt);
  const stage = !auth.isAuthenticated && !receipt ? 'session' : savedStage;
  const [checking, setChecking] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const alive = useRef(true);
  const signing = useRef(false);
  const [inSigning, setInSigning] = useState(false);
  const live = useRef(auth);
  useLayoutEffect(() => {
    live.current = auth;
  }, [auth]);
  const [voterId] = useState(auth.accountInfo?.dRepInfo?.dRepIdBech32 ?? '');
  const latestAction = useRef(action);
  useLayoutEffect(() => {
    latestAction.current = action;
  }, [action]);
  const current = () =>
    alive.current &&
    live.current.isAuthenticated &&
    live.current.accountInfo?.stakeKeyBech32 === stake &&
    live.current.accountInfo?.dRepInfo?.dRepIdBech32 === voterId &&
    draftOwner()?.network === CONFIGURED_NETWORK_ID;
  const checkpoint = (next: RationaleReceipt | null) => {
    writeRationaleReceipt(receiptKey, next);
    setReceipt(next);
  };
  const ready = async (allowMissingIdentity = false) => {
    if (!current()) throw new Error('session');
    const target = profileLookupId(drepId),
      voter = profileLookupId(voterId);
    if (
      !target ||
      !voter ||
      target !== voter ||
      (await verifyOwnership({ drepId: target, voterId: voter })).result !==
        true
    )
      throw new Error('owner');
    const result = await locateDRepGovAction(
      target,
      action.gov_action_proposal_id,
    );
    if (!current()) throw new Error('session');
    const row = result.found
      ? result.page.data.find(
          (item) =>
            item.gov_action_proposal_id === action.gov_action_proposal_id,
        )
      : null;
    if (!row) throw new Error('changed');
    const blocked = rationaleEligibility(row, true);
    if (blocked && !(allowMissingIdentity && blocked === 'identity'))
      throw new Error(blocked);
    if (
      row.vote !== vote.vote ||
      row.proposal_tx_hash !== vote.proposal_tx_hash ||
      row.gov_action_proposal_index !== vote.gov_action_proposal_index
    )
      throw new Error('changed');
    setVote(row);
    return row;
  };
  const failure = (error: unknown) => {
    if (!alive.current) return;
    const message = error instanceof Error ? error.message : '';
    if (
      (error as { response?: { status?: number } })?.response?.status === 401 ||
      message === 'session'
    ) {
      setStage('session');
      return;
    }
    const known = [
      'owner',
      'closed',
      'anchor',
      'identity',
      'choice',
      'changed',
    ] as const;
    setProblem(known.find((key) => key === message) ?? 'failed');
    setStage('review');
  };
  useEffect(() => {
    alive.current = true;
    if (!initialReceipt)
      void Promise.resolve()
        .then(() => ready(true))
        .then(() => {
          if (alive.current) {
            if (initialNoteId !== undefined) void copy(initialNoteId);
            else setStage('source');
          }
        })
        .catch(failure);
    return () => {
      alive.current = false;
    };
    // The mounted dialog locks the account, action and synced choice for this attempt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(
    () =>
      onSessionEnded(() => {
        if (!receipt) setStage('session');
      }),
    [receipt],
  );
  useEffect(() => {
    const now = auth.accountInfo?.stakeKeyBech32;
    if (
      (now && now !== stake) ||
      (auth.accountInfo?.dRepInfo?.dRepIdBech32 &&
        auth.accountInfo.dRepInfo.dRepIdBech32 !== voterId) ||
      (auth.isAuthenticated && draftOwner()?.network !== CONFIGURED_NETWORK_ID)
    )
      onClose();
  }, [
    auth.accountInfo?.dRepInfo?.dRepIdBech32,
    voterId,
    auth.accountInfo?.stakeKeyBech32,
    auth.isAuthenticated,
    stake,
    onClose,
  ]);
  useEffect(() => {
    if (!receipt || receipt.state === 'published') return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      setChecking(true);
      try {
        if ((await checkTxExists(receipt.hash)) === true && active) {
          checkpoint({ ...receipt, state: 'published' });
          setStage('published');
          return;
        }
      } catch {
        /* An unavailable indexer is not proof of rejection. */
      } finally {
        if (active) setChecking(false);
      }
      if (!active) return;
      if (Date.now() - receipt.startedAt >= PROFILE_CONFIRMATION_WINDOW)
        setStage('timedOut');
      else timer = setTimeout(() => void poll(), 2000);
    };
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
    // Receipt identity changes only at the shared transaction send checkpoint.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt, refresh]);
  const close = () => {
    if (signing.current) return;
    if (text.trim() && !receipt) setDiscard(true);
    else onClose();
  };
  const prepareHosting = () => {
    if (
      !text.trim() ||
      rationaleEligibility(vote, true) ||
      (requiresAcknowledgement && !acknowledged)
    )
      return;
    if (!flow) {
      const prepared = new ProfileHosting(
        { values: { comment: text }, baseHash: null, savedAt: Date.now() },
        {
          current,
          build: async () => {
            const context = createDRepVoteContext(['comment']);
            const { jsonld } = await getJSONLDFromData({
              body: { comment: text },
              context: { ...context, '@language': null },
              cip: CIP_100,
            });
            const limits = await getProfileLimits();
            if (
              new TextEncoder().encode(JSON.stringify(jsonld)).length >
              limits.metadataBytes
            )
              throw new Error('Metadata is too large');
            return jsonld;
          },
          image: async () => {
            throw new Error('No rationale image');
          },
          upload: postPreparedProfileMetadata,
          check: async (hash, url) => {
            const limits = await getProfileLimits();
            try {
              const address = new URL(url);
              if (
                !limits.urlSchemes.includes(address.protocol) ||
                address.username ||
                address.password ||
                new TextEncoder().encode(url).length > limits.anchorUrlBytes
              )
                return { valid: false, status: 'URL_NOT_ALLOWED' };
            } catch {
              return { valid: false, status: 'URL_NOT_ALLOWED' };
            }
            return postMetadata({ hash, url });
          },
        },
      );
      setFlow(prepared);
    }
    setStage('hosting');
  };
  const sign = async () => {
    if (
      signing.current ||
      !anchor ||
      receipt ||
      (requiresAcknowledgement && !acknowledged)
    )
      return;
    signing.current = true;
    setInSigning(true);
    setProblem(null);
    setStage('waiting');
    let sent: RationaleReceipt | null = null;
    const signingSession = sessionGeneration();
    const signingCurrent = () =>
      current() &&
      signingSession !== null &&
      sessionGeneration() === signingSession;
    try {
      await withProfileSigningLock(
        {
          stakeAddress: stake,
          drepId: profileLookupId(drepId) ?? drepId,
          network: CONFIGURED_NETWORK_ID,
        },
        async () => {
          const previous = readRationaleReceipt(receiptKey);
          if (previous) {
            setReceipt(previous);
            setStage(previous.state);
            return;
          }
          const row = await ready();
          const params = await getEpochParams();
          if (!signingCurrent()) throw new Error('session');
          const cert = await wallet.buildVote(
            row.vote,
            row.proposal_tx_hash,
            row.gov_action_proposal_index,
            voterId,
            anchor.url,
            anchor.hash,
          );
          await ready();
          if (!signingCurrent()) throw new Error('session');
          const hot = auth.activeProvider === AuthMethod.HOT_WALLET;
          const result = await wallet.signAndSubmitTransaction(
            'submitMetadataTxn',
            cert,
            {
              disableSigning: !hot,
              disableDownload: hot,
              deriveUtxosFrom: auth.accountInfo?.addressBech32 || undefined,
              review: {
                expectedStakeAddress: stake,
                protocolParams: params,
                autoSign: hot,
                summary: (
                  <>
                    <p>{t('resend')}</p>
                    <p className="wrap-anywhere">{anchor.url}</p>
                  </>
                ),
                beforeSubmit: async () => {
                  await ready();
                  if (!signingCurrent()) throw new Error('session');
                  if (rationaleEligibility(latestAction.current, true))
                    throw new Error('closed');
                },
                onSubmitting: (hash) => {
                  if (!signingCurrent()) throw new Error('session');
                  const pendingReceipt: RationaleReceipt = {
                    hash,
                    state: 'submitted',
                    startedAt: Date.now(),
                    choice: row.vote as RationaleChoice,
                  };
                  checkpoint(pendingReceipt);
                  sent = pendingReceipt;
                  setStage('submitted');
                },
              },
            },
          );
          if (!alive.current) return;
          if (result?.status === 'submitted') {
            if (!sent) throw new Error('Missing send checkpoint');
          } else if (
            ['declined', 'rejected', 'failed'].includes(result?.status)
          ) {
            if (sent) checkpoint(null);
            setProblem(result.status === 'declined' ? 'declined' : 'failed');
            setStage('review');
          } else if (!sent) throw new Error('Unexpected transaction result');
        },
      );
    } catch (error) {
      if (sent) setStage('submitted');
      else if (
        error instanceof Error &&
        error.message === TRANSACTION_CANCELLED
      ) {
        setProblem('declined');
        setStage('review');
      } else failure(error);
    } finally {
      signing.current = false;
      if (alive.current) setInSigning(false);
    }
  };
  const block =
    rationaleEligibility(action, true) ?? rationaleEligibility(vote, true);
  const titleKey: Record<Stage, string> = {
    source: 'write',
    copying: 'reviewTitle',
    write: 'write',
    review: 'reviewTitle',
    hosting: 'hosting',
    published: 'published',
    session: 'session',
    checking: 'checking',
    waiting: 'waiting',
    timedOut: 'timedOut',
    submitted: 'submitted',
  };
  const title = t(titleKey[stage]);
  const toSession = useCallback(() => setStage('session'), []);
  const pending = inSigning || stage === 'checking';
  const edit = () => {
    setFlow(null);
    setAnchor(null);
    setProblem(null);
    setStage('write');
  };
  const renderActions = () => {
    if (discard)
      return (
        <>
          <Button variant="secondary" onClick={() => setDiscard(false)}>
            {t('keep')}
          </Button>
          <Button onClick={onClose}>{t('discard')}</Button>
        </>
      );
    switch (stage) {
      case 'copying':
        return (
          <>
            <Button disabled>{t('publish')}</Button>
            {copyError === 'failed' && (
              <Button onClick={() => copyId !== undefined && void copy(copyId)}>
                {n('retry')}
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                copying.current?.abort();
                setStage('source');
              }}
            >
              {t('back')}
            </Button>
          </>
        );
      case 'write':
        return (
          <>
            <Button disabled={!text.trim()} onClick={() => setStage('review')}>
              {t('review')}
            </Button>
            <Button variant="secondary" onClick={close}>
              {t('back')}
            </Button>
          </>
        );
      case 'review':
        return (
          <>
            <Button
              disabled={
                !text.trim() ||
                (requiresAcknowledgement && !acknowledged) ||
                !!block ||
                (!!problem && problem !== 'declined' && problem !== 'failed')
              }
              aria-describedby={
                requiresAcknowledgement && !acknowledged ? hint : undefined
              }
              onClick={prepareHosting}
            >
              {t('publish')}
            </Button>
            <Button variant="secondary" onClick={edit}>
              {t('edit')}
            </Button>
            {!initialNoteId && (
              <Button
                variant="text"
                onClick={() => {
                  copying.current?.abort();
                  setStage('source');
                }}
              >
                {n('changeSource')}
              </Button>
            )}
          </>
        );
      case 'hosting':
        return (
          <>
            <Button
              disabled={!anchor}
              data-agent-confirm={t('resend')}
              onClick={() => void sign()}
            >
              {h('continue')}
            </Button>
            <Button variant="secondary" onClick={() => setStage('review')}>
              {t('back')}
            </Button>
          </>
        );
      case 'session':
        return (
          <>
            <Button onClick={() => auth.requestSignIn()}>{h('signIn')}</Button>
            <Button
              variant="secondary"
              disabled={!auth.isAuthenticated}
              onClick={() =>
                void ready(true)
                  .then(() => {
                    setProblem(null);
                    setStage('review');
                  })
                  .catch(failure)
              }
            >
              {t('resume')}
            </Button>
          </>
        );
      default:
        if (!receipt) return null;
        return (
          <>
            {stage === 'timedOut' && (
              <Button
                pending={checking}
                onClick={() => setRefresh((n) => n + 1)}
              >
                {t('check')}
              </Button>
            )}
            <Button variant="secondary" disabled={pending} onClick={close}>
              {t(stage === 'published' ? 'viewVote' : 'close')}
            </Button>
            {stage === 'published' && (
              <Button variant="text" onClick={close}>
                {t('close')}
              </Button>
            )}
          </>
        );
    }
  };
  const voteLabel = {
    Yes: 'vote.yes',
    No: 'vote.no',
    Abstain: 'vote.abstain',
    'Did not vote': 'vote.notVoted',
  }[vote.vote];
  const choiceLabels = {
    Yes: 'choiceYes',
    No: 'choiceNo',
    Abstain: 'choiceAbstain',
  };
  let receiptMessage = t(
    stage === 'timedOut' ? 'timeoutBody' : 'submittedBody',
  );
  if (stage === 'published' && receipt)
    receiptMessage = t('anchored', {
      network: CONFIGURED_NETWORK_NAME,
      choice: t(choiceLabels[receipt.choice]),
    });
  if (stage === 'source' && !discard)
    return (
      <RationaleNotePicker
        drepId={drepId}
        onSelect={(id, title) => void copy(id, title)}
        voteContext={vote.proposal?.title ?? vote.gov_action_proposal_id}
        onWrite={() => {
          setSource(null);
          setAcknowledged(false);
          edit();
        }}
        onClose={close}
        finalFocus={finalFocus}
      />
    );
  return (
    <Modal
      noteDialog={initialNoteId !== undefined}
      open
      size="rationale"
      title={title}
      focusTitle
      dismissible={!pending}
      finalFocus={finalFocus}
      hideCloseButton={pending}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      actions={
        <div className="flex w-full flex-col gap-3">
          {stage === 'review' && requiresAcknowledgement && !acknowledged && (
            <p id={hint}>{n('ackHint')}</p>
          )}
          <div className="flex flex-col gap-3 md:flex-row">
            {renderActions()}
          </div>
        </div>
      }
    >
      <div
        className="flex min-w-0 flex-col gap-4 wrap-anywhere"
        data-rationale-stage={stage}
      >
        <p className="type-label text-text-secondary">
          {t('fee')} · {CONFIGURED_NETWORK_NAME}
        </p>
        <div className="border-border-subtle bg-surface-sunken rounded-medium flex min-w-0 flex-col gap-2 border p-4">
          <p className="type-label">{votes(voteLabel)}</p>
          <p translate="no" lang="" className="type-body-strong">
            {vote.proposal?.title ?? vote.gov_action_proposal_id}
          </p>
          <p className="type-mono wrap-anywhere">
            {vote.gov_action_proposal_id}
          </p>
        </div>
        {stage === 'copying' && (
          <p role="status">
            {n(
              copyError === 'gone'
                ? 'gone'
                : copyError === 'failed'
                  ? 'copyFailed'
                  : 'copying',
              { title: copyTitle },
            )}
          </p>
        )}
        {stage === 'write' && (
          <Field className="flex min-w-0 flex-col gap-2">
            <FieldLabel className="type-label">{t('rationale')}</FieldLabel>
            <Textarea
              rows={6}
              value={text}
              onValueChange={setText}
              className={`${inputBase} rounded-medium h-auto min-h-32 p-3`}
            />
            <FieldDescription>{t('guidance')}</FieldDescription>
          </Field>
        )}
        {stage === 'review' && (
          <>
            {source && <p>{n('fromNote', { title: source.title })}</p>}
            <blockquote className="border-border-control bg-surface-sunken border-s-4 p-4">
              <div
                className={!expanded && text.length > 900 ? 'line-clamp-6' : ''}
              >
                <RationalePreview text={text} />
              </div>
            </blockquote>
            {text.length > 900 && (
              <Button
                variant="text"
                aria-expanded={expanded}
                onClick={() => setExpanded((value) => !value)}
              >
                {n(expanded ? 'lessText' : 'fullText')}
              </Button>
            )}
            {source && (
              <>
                {source.imagesRemoved > 0 && (
                  <p>{n('imagesRemoved', { count: source.imagesRemoved })}</p>
                )}
                {!text.trim() && <p role="status">{n('noText')}</p>}
                <p>{n('unchanged')}</p>
                {requiresAcknowledgement && (
                  <>
                    <p className="type-body-strong">
                      {n(`warning.${source.sharing}`)}
                    </p>
                    <p>{n('publishingInfo')}</p>
                    <p>{n(`remains.${source.sharing}`)}</p>
                    <Checkbox
                      label={n('ack')}
                      checked={acknowledged}
                      onCheckedChange={setAcknowledged}
                    />
                  </>
                )}
              </>
            )}
            <div className="bg-status-warning-bg text-text-primary rounded-medium p-4">
              <p className="type-body-strong">{t('permanent')}</p>
              <p>{t('resend')}</p>
            </div>
          </>
        )}
        {problem && <p role="alert">{t(`problems.${problem}`)}</p>}
        {stage === 'review' && block && block !== problem && (
          <p role="status">{t(`problems.${block}`)}</p>
        )}
        {stage === 'hosting' && flow && (
          <HostingStage
            flow={flow}
            drepId={drepId}
            setAnchor={setAnchor}
            onSession={toSession}
            notice={t('nothingSent')}
          />
        )}
        {stage === 'published' && source && (
          <>
            <p>{n('publishedUnchanged')}</p>
            <p>{n(`remains.${source.sharing}`)}</p>
          </>
        )}
        {stage === 'session' && <p>{h('sessionBody')}</p>}
        {stage === 'waiting' && (
          <p role="status">
            {auth.activeProvider === AuthMethod.CARDANO_SIGNER
              ? t('offline')
              : t('waitingBody')}
          </p>
        )}
        {receipt && (
          <>
            <p role="status">{receiptMessage}</p>
            <p className="type-mono wrap-anywhere">{receipt.hash}</p>
            <ExplorerLink
              kind="transaction"
              id={receipt.hash}
              label={t('transaction')}
            />
          </>
        )}
        <p
          className={`min-h-12 ${discard ? '' : 'invisible'}`}
          aria-hidden={!discard}
        >
          {t('discardBody')}
        </p>
      </div>
    </Modal>
  );
}
function HostingStage({
  flow,
  drepId,
  setAnchor,
  onSession,
  notice,
}: {
  flow: ProfileHosting;
  drepId: string;
  setAnchor: (anchor: ProfileSigningAnchor | null) => void;
  onSession: () => void;
  notice: string;
}) {
  useEffect(
    () =>
      flow.subscribe(() => {
        if (flow.snapshot().phase === 'session') onSession();
      }),
    [flow, onSession],
  );
  return (
    <ProfileHostingView
      flow={flow}
      embedded
      newPicture={false}
      notice={notice}
      drepId={drepId}
      network={CONFIGURED_NETWORK_ID}
      networkName={CONFIGURED_NETWORK_NAME}
      onAnchorChange={setAnchor}
    />
  );
}
