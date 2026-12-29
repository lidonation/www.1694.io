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
import { onSessionEnded, sessionGeneration } from '@/auth/sessionState';
import { useAuth } from '@/context/authContext';
import { useWallet } from '@/context/globalContext';
import { useProfileOwnership } from '@/hooks/useProfileOwnership';
import { Modal } from '@/components/ui/Modal';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { useOpenTransaction } from '@/hooks/useOpenTransaction';
import { transactionPath } from '@/lib/transactions/receipts';
import { useRouter } from '@/navigation';
import { RationalePreview } from '@/components/governance/VoteRationale';
import { ProfileHostingView } from '@/components/profile/ProfileHostingView';
import { ProfileHosting } from '@/lib/profileHosting';
import type { ProfileSigningAnchor } from '@/lib/profileHosting.types';
import { getProfileLimits } from '@/lib/profileLimits';
import { profileLookupId } from '@/lib/profileRoute';
import { draftOwner } from '@/lib/accountDrafts';
import { buildVoteRationaleDocument } from '@/lib/buildVoteRationaleDocument';
import { RationaleTextEditor } from './RationaleTextEditor';
import { withProfileSigningLock } from '@/lib/profileOperation';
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
  const t = useTranslations('homePanels');
  if (!isOwner) return null;
  return (
    <div className="border-border-subtle bg-surface-sunken rounded-large gap-space-3 p-space-4 flex flex-wrap items-center justify-between border">
      <p className="type-body-strong">{t('takePart')}</p>
      <Button variant="secondary" href="/voting-center">
        {t('openVotingCenter')}
      </Button>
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
  if (receipt && !open)
    return (
      <Button variant="secondary" href={transactionPath(receipt.hash)}>
        {t('status')}
      </Button>
    );
  return (
    <>
      <Button
        variant="secondary"
        disabled={storageFailed || !available}
        onClick={(event) => {
          origin.current = event.currentTarget;
          setSession({ key, stake });
        }}
      >
        {t('add')}
      </Button>
      {storageFailed && <p>{t('storageFailed')}</p>}
      {session && (
        <RationaleDialog
          key={session.key}
          drepId={drepId}
          action={action}
          receiptKey={session.key}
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
  | 'session';
export function RationaleDialog({
  drepId,
  action,
  receiptKey,
  stake,
  onClose,
  finalFocus,
  initialNoteId,
  initialNoteTitle,
}: {
  drepId: string;
  action: DRepGovActionVote;
  receiptKey: string;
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
  const openTransaction = useOpenTransaction();
  const { push } = useRouter();
  const [savedStage, setStage] = useState<Stage>('checking');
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
  const stage = auth.isAuthenticated ? savedStage : 'session';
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
  useEffect(() => onSessionEnded(() => setStage('session')), []);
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
  const close = () => {
    if (signing.current) return;
    if (text.trim()) setDiscard(true);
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
            const jsonld = await buildVoteRationaleDocument(text);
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
  const follow = (sent: RationaleReceipt) => {
    openTransaction({
      transactions: [{ hash: sent.hash }],
      subject: {
        kind: 'rationale',
        drepId,
        action: action.gov_action_proposal_id,
        title: action.proposal?.title ?? action.gov_action_proposal_id,
        choice: sent.choice,
        receiptKey,
      },
    });
    onClose();
  };
  const sign = async () => {
    if (
      signing.current ||
      !anchor ||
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
            // Another tab sent it; follow that one instead of sending again.
            push(transactionPath(previous.hash));
            onClose();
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
                  writeRationaleReceipt(receiptKey, pendingReceipt);
                  sent = pendingReceipt;
                },
              },
            },
          );
          // Sent is sent: it is followed even if the dialog closed meanwhile.
          if (result?.status === 'submitted') {
            if (!sent) throw new Error('Missing send checkpoint');
            follow(sent);
          } else if (!alive.current) {
            return;
          } else if (
            ['declined', 'rejected', 'failed'].includes(result?.status)
          ) {
            if (sent) writeRationaleReceipt(receiptKey, null);
            setProblem(result.status === 'declined' ? 'declined' : 'failed');
            setStage('review');
          } else if (!sent) throw new Error('Unexpected transaction result');
        },
      );
    } catch (error) {
      // A lost answer says nothing about the outcome, so it is followed too.
      if (sent) follow(sent);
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
    session: 'session',
    checking: 'checking',
    waiting: 'waiting',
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
            <OnlineButton onClick={() => auth.requestSignIn()}>
              {h('signIn')}
            </OnlineButton>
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
        return null;
    }
  };
  const voteLabel = {
    Yes: 'vote.yes',
    No: 'vote.no',
    Abstain: 'vote.abstain',
    'Did not vote': 'vote.notVoted',
  }[vote.vote];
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
        <div className="gap-space-3 flex w-full flex-col">
          {stage === 'review' && requiresAcknowledgement && !acknowledged && (
            <p id={hint}>{n('ackHint')}</p>
          )}
          <div className="gap-space-3 flex flex-col md:flex-row">
            {renderActions()}
          </div>
        </div>
      }
    >
      <div
        className="gap-space-4 flex min-w-0 flex-col wrap-anywhere"
        data-rationale-stage={stage}
      >
        <p className="type-label text-text-secondary">
          {t('fee')} · {CONFIGURED_NETWORK_NAME}
        </p>
        <div className="border-border-subtle bg-surface-sunken rounded-medium gap-space-2 p-space-4 flex min-w-0 flex-col border">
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
          <RationaleTextEditor text={text} onChange={setText} />
        )}
        {stage === 'review' && (
          <>
            {source && <p>{n('fromNote', { title: source.title })}</p>}
            <blockquote className="border-border-control bg-surface-sunken p-space-4 border-s-4">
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
            <div className="bg-status-warning-bg text-text-primary rounded-medium p-space-4">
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
        {stage === 'session' && <p>{h('sessionBody')}</p>}
        {stage === 'waiting' && (
          <p role="status">
            {auth.activeProvider === AuthMethod.CARDANO_SIGNER
              ? t('offline')
              : t('waitingBody')}
          </p>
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
