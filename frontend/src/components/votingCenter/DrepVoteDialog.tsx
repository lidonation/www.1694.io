'use client';

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { readGovernanceIdentity } from '@/auth/governanceSession';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from '@ui-sdk/react/accordion';
import {
  rationaleHosting,
  rationalePublicationProblem,
} from '@/lib/rationaleHosting';
import {
  readRationaleDraft,
  saveRationaleDraft,
} from '@/lib/votingCenterRationale';
import { RATIONALE_CHARACTER_LIMIT } from '@/lib/votingCenterRationale.types';
import { publishVotingCenterRationale } from '@/services/requests/publishVotingCenterRationale';
import { Field as UiField, FieldLabel } from '@ui-sdk/react/field';
import { MarkdownEditor } from '@/components/editor/MarkdownEditor';
import { Field } from '@/components/ui/Field';
import { Link } from '@/components/ui/Link';
import { Modal } from '@/components/ui/Modal';
import type { CardanoApiWallet } from '@/models/wallet';
import { browserWallets } from '@/lib/cardano/browserWallets';
import {
  readBallot,
  type BallotChoice,
} from '@/services/requests/votingCenterBallot';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { transactionExplorerUrl } from '@/lib/external/urls';
import {
  checkVotingFees,
  DEFAULT_DONATION_ADA,
  DONATION_PRESETS_ADA,
  donationLovelace,
  errorCode,
  prepareVotingFees,
  signVotingFees,
  submitFees,
  type FeeDraft,
  type FeeMode,
} from '@/lib/cardano/votingCenterFees';
import { transactionReason } from '@/lib/transactionOutcome';
import type {
  RationaleDraft,
  RationaleScope,
} from '@/lib/votingCenterRationale.types';
import {
  readVoteReceipt,
  VOTE_RECEIPT_EXPIRY_MS,
  writeVoteReceipt,
  type VoteReceipt,
} from '@/lib/votingCenterVoteReceipt';
import {
  buildDrepVote,
  getVoteReview,
} from '@/services/requests/votingCenterVote';
import {
  getDrepQueue,
  isClosedAction,
  responseStatus,
  type Choice,
} from '@/services/requests/votingCenter';
import { useSignerSession } from './useSignerSession';
import { votingCenterKey } from './useVotingCenter';
import { DrepOfflineSigning } from './DrepOfflineSigning';
import { ballotKey } from './useBallot';

const CHECK_WINDOW_MS = 45_000;
const CHECK_INTERVAL_MS = 2_500;
type Problem = {
  kind:
    | 'declined'
    | 'rejected'
    | 'expired'
    | 'failed'
    | 'closed'
    | 'owner'
    | 'changed';
  reason?: string;
};
type Step = 'choice' | 'why' | 'survey' | 'fee' | 'gift' | 'wallet' | 'confirm';

export function DrepVoteDialog({
  scope,
  title,
  choice: initialChoice,
  rationale: existing,
  ballot,
  disabled = false,
  label,
  hidden,
  onConfirmed,
}: {
  scope: RationaleScope;
  title: string;
  choice: Choice | null;
  rationale: RationaleDraft['publication'];
  ballot?: BallotChoice;
  disabled?: boolean;
  label: string;
  hidden?: boolean;
  onConfirmed: (receipt: VoteReceipt) => void;
}) {
  const t = useTranslations('votingCenter');
  const tx = useTranslations('transactionResult');
  const result = useTranslations('delegationResult');
  const [choice, setChoice] = useState(initialChoice);
  const [rationale, setRationale] = useState(existing);
  // The latest published rationale: a rationale published here outlives a closed dialog.
  const [saved, setSaved] = useState(existing);
  const [text, setText] = useState('');
  const reasonTooLong = text.length > RATIONALE_CHARACTER_LIMIT;
  const reasonProblemId = useId();
  const [publishing, setPublishing] = useState(false);
  const [uploadProblem, setUploadProblem] = useState<
    'closed' | 'session' | 'uploadFailed'
  >();
  const [step, setStep] = useState<Step>('choice');
  const triggers = useRef(new Map<Step, HTMLButtonElement>());
  const shownStep = useRef<Step | undefined>(undefined);
  const [open, setOpen] = useState(false);
  // Cardano Signer or cardano-cli instead of a browser wallet (sponsored fee only).
  const [offline, setOffline] = useState(false);
  const signerSession = useSignerSession();
  const queryClient = useQueryClient();
  const [walletId, setWalletId] = useState('');
  const [walletApi, setWalletApi] = useState<CardanoApiWallet>();
  const wallets = open ? browserWallets() : [];
  const [includeSurvey, setIncludeSurvey] = useState(
    ballot?.includeSurvey ?? true,
  );
  const [feeMode, setFeeMode] = useState<FeeMode>('sponsored');
  const [donate, setDonate] = useState(false);
  const [donation, setDonation] = useState(DEFAULT_DONATION_ADA);
  const [fallback, setFallback] = useState(false);
  const [draft, setDraft] = useState<FeeDraft>();
  const [draftBallot, setDraftBallot] = useState<BallotChoice>();
  const [busy, setBusy] = useState<'prepare' | 'sign' | null>(null);
  const lock = useRef(false);
  const [problem, setProblem] = useState<Problem>();
  const [receipt, setReceipt] = useState(() => readVoteReceipt(scope));
  const [confirmed, setConfirmed] = useState(false);
  const [nextAction, setNextAction] = useState<string>();
  const [timedOut, setTimedOut] = useState(false);
  const [acceptedHash, setAcceptedHash] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const onConfirmedRef = useRef(onConfirmed);
  useEffect(() => {
    onConfirmedRef.current = onConfirmed;
  }, [onConfirmed]);

  const review = useQuery({
    queryKey: votingCenterKey(scope.credential, 'vote-review', scope.actionRef),
    queryFn: () => getVoteReview(scope.actionRef),
    enabled: open && !receipt && !confirmed,
    retry: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  const survey = includeSurvey ? (review.data?.survey ?? null) : null;
  const sponsored = !fallback && review.data?.sponsorship.available;
  const mode = sponsored ? feeMode : 'self-pay';
  const hash = receipt?.hash;
  const { credential, actionRef, network } = scope;
  useEffect(() => {
    if (!hash || !open || busy || confirmed || !receipt) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();
    // Not on chain after its TTL plus indexer lag, so it can never land.
    const expired = (known = false) => {
      if (!known && Date.now() - receipt.signedAt < VOTE_RECEIPT_EXPIRY_MS)
        return false;
      writeVoteReceipt({ credential, actionRef, network }, null);
      setReceipt(null);
      setProblem({ kind: 'expired' });
      return true;
    };
    const check = async () => {
      try {
        const status = await checkVotingFees(hash);
        if (cancelled) return;
        if (status.txHash === hash && status.state === 'confirmed') {
          setConfirmed(true);
          writeVoteReceipt({ credential, actionRef, network }, null);
          onConfirmedRef.current(receipt);
          void getDrepQueue()
            .then(({ actions }) => {
              const next = actions.find(
                (a) => a.action !== actionRef && !a.vote,
              );
              if (next)
                setNextAction(
                  canonicalGovernanceActionId(next.action) ?? undefined,
                );
            })
            .catch(() => undefined);
          return;
        }
        if (status.txHash === hash && status.state === 'submitted') {
          setAcceptedHash(hash);
        }
        // The server has already seen the TTL pass with nothing on chain.
        if (status.txHash === hash && status.state === 'expired') {
          expired(true);
          return;
        }
        if (status.txHash === hash && status.state === 'rejected') {
          writeVoteReceipt({ credential, actionRef, network }, null);
          setReceipt(null);
          setProblem({ kind: 'rejected' });
          return;
        }
        if (expired()) return;
      } catch (error) {
        // Only "no such submission" past the TTL resolves it; other failures stay uncertain.
        if (responseStatus(error) === 404 && expired()) return;
      }
      if (cancelled) return;
      if (Date.now() - started >= CHECK_WINDOW_MS) setTimedOut(true);
      else timer = setTimeout(() => void check(), CHECK_INTERVAL_MS);
    };
    void check();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    actionRef,
    attempt,
    busy,
    confirmed,
    credential,
    hash,
    network,
    open,
    receipt,
  ]);

  const changeOpen = (next: boolean) => {
    if (lock.current) return;
    setOffline(false);
    if (!next) {
      setWalletApi(undefined);
      setNextAction(undefined);
      setDraft(undefined);
      setProblem(undefined);
      if (confirmed) {
        setReceipt(null);
        setConfirmed(false);
      }
    } else {
      setTimedOut(false);
      setStep('choice');
      const latest = readRationaleDraft(scope)?.publication ?? existing;
      setChoice(initialChoice);
      setSaved(latest);
      setRationale(latest);
      setText('');
      setUploadProblem(undefined);
      setWalletId('');
      if (!receipt) {
        setIncludeSurvey(ballot?.includeSurvey ?? true);
        setFeeMode('sponsored');
        setFallback(false);
        setDonate(false);
        setDonation(DEFAULT_DONATION_ADA);
      }
    }
    setOpen(next);
  };
  const checkIdentity = async (wallet: CardanoApiWallet) => {
    try {
      return (
        (await readGovernanceIdentity(wallet, 'drep')).credential === credential
      );
    } catch {
      return false;
    }
  };
  const change = (fn: () => void) => {
    if (lock.current) return;
    setDraft(undefined);
    setProblem(undefined);
    fn();
  };

  const advance = (next: Step) => change(() => setStep(next));
  const publish = async () => {
    if (lock.current || !text.trim() || reasonTooLong) return;
    lock.current = true;
    setPublishing(true);
    setUploadProblem(undefined);
    let status: number | undefined;
    try {
      const flow = rationaleHosting(text, async (metadataText) => {
        try {
          return await publishVotingCenterRationale(scope, metadataText);
        } catch (error) {
          status = responseStatus(error);
          throw error;
        }
      });
      await flow.prepare();
      if (!flow.snapshot().file) throw new Error('rationale_file');
      await flow.upload();
      const file = flow.anchor();
      if (!file) throw new Error('rationale_upload');
      const publication = { url: file.url, hash: file.hash };
      // Keep the published text as the action's draft, as the rationale page does.
      const previous = readRationaleDraft(scope);
      saveRationaleDraft(scope, {
        text,
        privateSource: false,
        checklist: previous?.checklist && {
          ...previous.checklist,
          include: false,
        },
        publication,
      });
      setSaved(publication);
      setRationale(publication);
      setStep(review.data?.survey ? 'survey' : 'fee');
    } catch {
      setUploadProblem(rationalePublicationProblem(status));
    } finally {
      lock.current = false;
      setPublishing(false);
    }
  };
  const run = async (selectedWallet = walletId) => {
    if (lock.current || !choice || receipt || !review.data) return;
    lock.current = true;
    setBusy('prepare');
    setProblem(undefined);
    try {
      const wallet =
        (draft ? walletApi : undefined) ??
        (await window.cardano?.[selectedWallet]?.enable({
          extensions: [{ cip: 95 }],
        }));
      if (!wallet || !(await checkIdentity(wallet))) {
        setProblem({ kind: 'owner' });
        return;
      }
      setWalletApi(wallet);
      if (!draft) {
        const prepared = await prepareVotingFees(
          wallet,
          {
            mode,
            donationAda: mode === 'self-pay' && donate ? donation : undefined,
          },
          (fee) =>
            buildDrepVote(actionRef, {
              credential,
              choice,
              rationale,
              survey,
              fee,
            }),
        );
        if (prepared.status === 'offer-self-pay') {
          setFallback(true);
          setStep('fee');
        } else {
          setDraft(prepared.draft);
          setDraftBallot(ballot);
        }
        return;
      }
      if (draftBallot) {
        const latest = (await readBallot(credential)).entries.find(
          (entry) => entry.action === actionRef,
        );
        if (
          !latest ||
          latest.choice !== draftBallot.choice ||
          latest.includeSurvey !== draftBallot.includeSurvey ||
          latest.inBallot !== draftBallot.inBallot ||
          JSON.stringify(latest.rationale) !==
            JSON.stringify(draftBallot.rationale)
        ) {
          setDraft(undefined);
          setProblem({ kind: 'changed' });
          return;
        }
      }
      const current = await getVoteReview(actionRef);
      if (
        survey &&
        (survey.txHash !== current.survey?.txHash ||
          survey.index !== current.survey?.index ||
          survey.source !== current.survey?.source)
      ) {
        setDraft(undefined);
        void review.refetch();
        setProblem({ kind: 'changed' });
        return;
      }
      if (!(await checkIdentity(wallet))) {
        setProblem({ kind: 'owner' });
        return;
      }
      setBusy('sign');
      const record = {
        hash: draft.txHash,
        choice,
        ballot: draftBallot,
        survey: !!survey,
        accepted: false,
        signedAt: Date.now(),
      };
      const outcome = await signVotingFees(wallet, draft, (payload) => {
        writeVoteReceipt(scope, record);
        setReceipt(record);
        return submitFees(payload);
      });
      setDraft(undefined);
      if (
        outcome.status === 'pending' ||
        outcome.status === 'submitted' ||
        outcome.status === 'confirmed'
      ) {
        const pending = { ...record, accepted: outcome.status !== 'pending' };
        writeVoteReceipt(scope, pending);
        setReceipt(pending);
        return;
      }
      writeVoteReceipt(scope, null);
      setReceipt(null);
      if (outcome.status === 'offer-self-pay') {
        setFallback(true);
        setStep('fee');
      } else if (outcome.status === 'rejected' || outcome.status === 'declined')
        setProblem({ kind: outcome.status });
      else
        setProblem({
          kind: 'failed',
          reason: 'reason' in outcome ? outcome.reason : undefined,
        });
    } catch (error) {
      if (isClosedAction(error)) setProblem({ kind: 'closed' });
      else if (responseStatus(error) === 401 || responseStatus(error) === 403)
        setProblem({ kind: 'owner' });
      else if (errorCode(error) === 'vote_survey_changed') {
        setProblem({ kind: 'changed' });
        void review.refetch();
      } else setProblem({ kind: 'failed', reason: transactionReason(error) });
      setDraft(undefined);
    } finally {
      lock.current = false;
      setBusy(null);
    }
  };

  let validDonation = true;
  if (mode === 'self-pay' && donate) {
    try {
      donationLovelace(donation);
    } catch {
      validDonation = false;
    }
  }
  const failure =
    problem ??
    (review.isError
      ? { kind: isClosedAction(review.error) ? 'closed' : 'failed' }
      : undefined);
  const accepted = receipt?.accepted || (!!hash && acceptedHash === hash);
  let buttonLabel: 'preparing' | 'signing' | 'sign' | 'prepare' = 'prepare';
  if (busy === 'prepare') buttonLabel = 'preparing';
  else if (busy === 'sign') buttonLabel = 'signing';
  else if (draft) buttonLabel = 'sign';
  const current = draft
    ? 'confirm'
    : step === 'survey' && !review.data?.survey
      ? 'fee'
      : step;
  useEffect(() => {
    if (!open) {
      shownStep.current = undefined;
      return;
    }
    if (busy || publishing || receipt) return;
    // Focus follows a step change only; opening keeps the title focus and a failure keeps its place.
    if (shownStep.current && shownStep.current !== current)
      triggers.current.get(current)?.focus();
    shownStep.current = current;
  }, [current, open, busy, publishing, receipt]);
  let actions;
  if (confirmed) {
    actions = (
      <>
        <Button
          href={
            nextAction
              ? `/voting-center/actions/${nextAction}`
              : '/voting-center'
          }
        >
          {t(nextAction ? 'vote.next' : 'vote.queue')}
        </Button>
        <Button variant="secondary" onClick={() => changeOpen(false)}>
          {tx('close')}
        </Button>
      </>
    );
  } else if (receipt) {
    if (timedOut)
      actions = (
        <Button
          onClick={() => {
            setTimedOut(false);
            setAttempt((n) => n + 1);
          }}
        >
          {tx('checkAgain')}
        </Button>
      );
  } else if (failure?.kind !== 'closed') {
    actions = review.isError ? (
      <Button onClick={() => void review.refetch()}>
        {result('tryAgain')}
      </Button>
    ) : (
      draft && (
        <Button
          disabled={!review.data || !!busy || !validDonation || !walletId}
          onClick={() => void run()}
        >
          {t(`vote.${buttonLabel}`)}
        </Button>
      )
    );
  }
  let outcomeTitle = t(accepted ? 'vote.submitted' : 'vote.uncertain');
  if (timedOut) outcomeTitle = tx('timedOutAlert');
  const failureTitle = () => {
    if (!failure) return '';
    if (failure.kind === 'declined') return result('declinedAlert');
    if (failure.kind === 'rejected') return result('rejectedAlert');
    return t(`vote.${failure.kind}`);
  };
  const afterRationale = review.data?.survey ? 'survey' : 'fee';
  const skip = t('vote.skip');
  const choiceLabel = choice ? t(`choice.${choice}`) : '';
  const steps: {
    id: Step;
    label: string;
    summary: string;
    content: ReactNode;
  }[] = [
    {
      id: 'choice' as const,
      label: t('review.yourChoice'),
      summary: choiceLabel,
      content: (
        <div className="flex flex-wrap gap-2">
          {(['yes', 'no', 'abstain'] as const).map((v) => (
            <Button
              type="button"
              key={v}
              variant="secondary"
              aria-pressed={choice === v}
              onClick={() => {
                setChoice(v);
                advance('why');
              }}
            >
              {choice === v && <span aria-hidden="true">✓ </span>}
              {t(`choice.${v}`)}
            </Button>
          ))}
        </div>
      ),
    },
    {
      id: 'why' as const,
      label: t('review.rationale'),
      summary: rationale ? t('vote.included') : skip,
      content: (
        <>
          {saved && (
            <>
              <p className="break-all">{saved.url}</p>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setRationale(saved);
                  advance(afterRationale);
                }}
              >
                {t('vote.useSaved')}
              </Button>
            </>
          )}
          <UiField className="grid gap-2">
            <FieldLabel>{t('vote.why')}</FieldLabel>
            <MarkdownEditor
              label={t('vote.why')}
              reader="anchor"
              rows={4}
              maxLength={RATIONALE_CHARACTER_LIMIT}
              value={text}
              onValueChange={setText}
              aria-invalid={reasonTooLong || undefined}
              aria-describedby={reasonTooLong ? reasonProblemId : undefined}
            />
            {reasonTooLong && (
              <p
                id={reasonProblemId}
                role="alert"
                className="type-body-small text-status-danger"
              >
                {t('rationale.tooLong')}
              </p>
            )}
          </UiField>
          <p className="type-body-small text-text-secondary">
            {t('rationale.permanence')}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setRationale(null);
                advance(afterRationale);
              }}
            >
              {t('vote.skipReason')}
            </Button>
            <Button
              disabled={!text.trim() || reasonTooLong || publishing}
              onClick={() => void publish()}
            >
              {t(publishing ? 'rationale.publishing' : 'rationale.publish')}
            </Button>
          </div>
          {uploadProblem && (
            <Alert kind="danger" title={t(`rationale.${uploadProblem}`)}>
              {null}
            </Alert>
          )}
        </>
      ),
    },
    ...(review.data?.survey
      ? [
          {
            id: 'survey' as const,
            label: t('review.survey'),
            summary: includeSurvey ? choiceLabel : skip,
            content: (
              <>
                <p>
                  {t(`review.source.${review.data.survey.source}`)} ·{' '}
                  {t('vote.oneSignature')}
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setIncludeSurvey(true);
                    advance('fee');
                  }}
                >
                  {t('vote.includeSurvey')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setIncludeSurvey(false);
                    advance('fee');
                  }}
                >
                  {t('vote.only')}
                </Button>
              </>
            ),
          },
        ]
      : []),
    {
      id: 'fee' as const,
      label: t('vote.fee'),
      summary: t(
        mode === 'sponsored' ? 'vote.sponsoredSummary' : 'vote.selfPay',
      ),
      content: (
        <>
          {review.data &&
          (fallback ||
            (!sponsored &&
              review.data.sponsorship.used < review.data.sponsorship.limit)) ? (
            <Alert kind="warning" title={t('vote.unavailable')}>
              {null}
            </Alert>
          ) : null}
          {sponsored && review.data && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setFeeMode('sponsored');
                setDonate(false);
                advance('wallet');
              }}
            >
              {t('vote.sponsored', {
                current: review.data.sponsorship.used + 1,
                limit: review.data.sponsorship.limit,
              })}
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setFeeMode('self-pay');
              advance('gift');
            }}
          >
            {t('vote.selfPay')}
          </Button>
        </>
      ),
    },
    ...(mode === 'self-pay'
      ? [
          {
            id: 'gift' as const,
            label: t('vote.donate'),
            summary: donate ? `${donation} ADA` : skip,
            content: (
              <>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setDonate(false);
                      advance('wallet');
                    }}
                  >
                    {t('vote.noGift')}
                  </Button>
                  {DONATION_PRESETS_ADA.map((v) => (
                    <Button
                      type="button"
                      variant="secondary"
                      key={v}
                      onClick={() => {
                        setDonation(v);
                        setDonate(true);
                        advance('wallet');
                      }}
                    >{`${v} ADA`}</Button>
                  ))}
                </div>
                <Field
                  label={t('vote.donation')}
                  value={donation}
                  onChange={(e) => {
                    setDonation(e.target.value);
                    setDonate(true);
                  }}
                  error={!validDonation ? t('vote.donationMinimum') : undefined}
                />
                <Button
                  disabled={!validDonation || !donate}
                  onClick={() => advance('wallet')}
                >
                  {t('vote.donate')}
                </Button>
              </>
            ),
          },
        ]
      : []),
    {
      id: 'wallet' as const,
      label: t('vote.wallet'),
      summary: wallets.find(([id]) => id === walletId)?.[1].name ?? walletId,
      content: (
        <>
          {mode === 'sponsored' ? (
            <div className="flex flex-col items-start gap-2">
              <p>
                {t(
                  signerSession
                    ? 'offlineSigning.signerSession'
                    : 'offlineSigning.optionHint',
                )}
              </p>
              <Button
                type="button"
                variant="secondary"
                onClick={() => change(() => setOffline(true))}
              >
                {t('offlineSigning.option')}
              </Button>
            </div>
          ) : (
            signerSession && <p>{t('offlineSigning.sponsoredOnly')}</p>
          )}
          {!wallets.length ? (
            <p>{t('vote.noWallet')}</p>
          ) : (
            <p>{t(`vote.${busy ? 'preparing' : 'prepare'}`)}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {wallets.map(([id, w]) => (
              <Button
                type="button"
                variant="secondary"
                key={id}
                onClick={() => {
                  setWalletId(id);
                  void run(id);
                }}
              >
                {wallets.some(([other, x]) => other !== id && x.name === w.name)
                  ? `${w.name} (${id})`
                  : w.name}
              </Button>
            ))}
          </div>
        </>
      ),
    },
    {
      id: 'confirm' as const,
      label: t('vote.confirm'),
      summary: '',
      content: (
        <>
          <p className="font-semibold">
            {title} · {choiceLabel}
          </p>
          {rationale && (
            <p className="break-all">
              {t('review.rationale')}: {rationale.url}
            </p>
          )}
          {survey && (
            <p>
              {t('review.survey')}: {choiceLabel}
            </p>
          )}
          {donate && mode === 'self-pay' && (
            <p>
              {t('vote.donation')}: {donation}
            </p>
          )}
        </>
      ),
    },
  ];
  const position = steps.findIndex((row) => row.id === current);
  return (
    <Modal
      open={open}
      onOpenChange={changeOpen}
      title={t(confirmed ? 'vote.confirmed' : 'vote.title')}
      size="preferences"
      focusTitle
      dismissible={!busy && !publishing}
      hideCloseButton={!!busy || publishing || confirmed}
      trigger={
        hidden && !receipt ? undefined : (
          <Button fullWidth disabled={!receipt && (!initialChoice || disabled)}>
            {receipt && !confirmed ? t('vote.viewSubmission') : label}
          </Button>
        )
      }
      actions={actions}
    >
      {receipt && !busy ? (
        <div className="flex flex-col items-start gap-3" aria-live="polite">
          {confirmed ? (
            <p>
              {t(receipt.survey ? 'vote.recordedSurvey' : 'vote.recorded', {
                choice: t(`choice.${receipt.choice}`),
              })}
            </p>
          ) : (
            <Alert kind={timedOut ? 'warning' : 'info'} title={outcomeTitle}>
              {timedOut ? tx('timedOutBody') : tx('waiting')}
            </Alert>
          )}
          {!confirmed && !timedOut && (
            <ol aria-label={tx('progress')}>
              <li>{tx('signed')}</li>
              {accepted && <li>{tx('sent')}</li>}
            </ol>
          )}
          <p className="font-mono break-all">
            {tx('transaction')}: {receipt.hash}
          </p>
          <Link href={transactionExplorerUrl(receipt.hash)} external>
            {tx('viewTransaction')}
          </Link>
        </div>
      ) : offline && choice && mode === 'sponsored' ? (
        <DrepOfflineSigning
          credential={credential}
          votes={[
            {
              action: actionRef,
              choice,
              rationale,
              includeSurvey: !!survey,
            },
          ]}
          onBack={() => setOffline(false)}
          // An offline vote has no fee receipt, so refresh the queue and ballot from the server.
          onSent={() => {
            void queryClient.invalidateQueries({
              queryKey: votingCenterKey(credential, 'queue'),
            });
            void queryClient.invalidateQueries({
              queryKey: ballotKey(credential),
            });
          }}
        />
      ) : (
        <div className="flex flex-col gap-3">
          <p className="type-label wrap-anywhere">{title}</p>
          <p className="text-text-secondary type-body-small">
            {t('vote.public')}
          </p>
          {review.isPending && <p role="status">{t('vote.loading')}</p>}
          {review.data && (
            <Accordion
              value={[current]}
              collapsible={false}
              disabled={!!busy || publishing}
              onValueChange={([next]) => {
                const target = steps.find((row) => row.id === next);
                if (target) advance(target.id);
              }}
            >
              {steps.map(({ id, label, summary, content }, index) => {
                const completed = index < position;
                return (
                  <AccordionItem
                    key={id}
                    value={id}
                    disabled={index > position}
                    className="border-border-subtle border-t"
                  >
                    <AccordionHeader>
                      <AccordionTrigger
                        ref={(node) => {
                          if (node) triggers.current.set(id, node);
                          else triggers.current.delete(id);
                        }}
                        className="flex w-full items-center gap-3 py-4 text-start font-semibold focus-visible:outline"
                      >
                        <span
                          aria-hidden="true"
                          className={`grid size-8 shrink-0 place-items-center rounded-full ${completed ? 'bg-status-success-bg text-status-success' : current === id ? 'bg-action-primary text-action-on-primary' : 'bg-surface-sunken'}`}
                        >
                          {completed ? '✓' : index + 1}
                        </span>
                        <span className="min-w-0 flex-1 wrap-anywhere">
                          {label}
                        </span>
                        {completed && (
                          <span className="text-text-secondary max-w-[43%] text-end text-sm font-normal wrap-anywhere">
                            {summary}
                          </span>
                        )}
                        <span
                          aria-hidden="true"
                          className={`me-1 size-2 shrink-0 border-r-2 border-b-2 ${current === id ? 'rotate-225' : 'rotate-45'}`}
                        />
                      </AccordionTrigger>
                    </AccordionHeader>
                    <AccordionPanel>
                      {current === id && (
                        <fieldset
                          disabled={!!busy || publishing}
                          className="flex min-w-0 flex-col gap-4 pt-2 pb-5"
                        >
                          {content}
                        </fieldset>
                      )}
                    </AccordionPanel>
                  </AccordionItem>
                );
              })}
            </Accordion>
          )}
          {draft && (
            <p role="status">
              {t('vote.estimate', {
                fee: Number(draft.feeLovelace) / 1_000_000,
              })}
            </p>
          )}
          {busy === 'sign' && <p role="status">{t('vote.walletPrompt')}</p>}
          {failure && (
            <Alert
              kind={
                failure.kind === 'declined' || failure.kind === 'expired'
                  ? 'warning'
                  : 'danger'
              }
              title={failureTitle()}
            >
              {failure.kind === 'expired'
                ? t('vote.expiredBody')
                : failure.kind !== 'rejected' && t('vote.nothingSent')}
              {(failure.kind === 'failed' || failure.kind === 'rejected') && (
                <span className="block">
                  {tx('reason')}: {failure.reason || tx('unknownReason')}
                </span>
              )}
            </Alert>
          )}
        </div>
      )}
    </Modal>
  );
}
