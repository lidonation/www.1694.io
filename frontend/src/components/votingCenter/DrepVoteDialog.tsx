'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { readGovernanceIdentity } from '@/auth/governanceSession';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Field } from '@/components/ui/Field';
import { Link } from '@/components/ui/Link';
import { Modal } from '@/components/ui/Modal';
import { RadioGroup } from '@/components/ui/RadioGroup';
import type { CardanoApiWallet } from '@/models/wallet';
import {
  readBallot,
  type BallotChoice,
} from '@/services/requests/votingCenterBallot';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { transactionExplorerUrl } from '@/lib/external/urls';
import {
  checkVotingFees,
  DEFAULT_DONATION_ADA,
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
import { votingCenterKey } from './useVotingCenter';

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

export function DrepVoteDialog({
  scope,
  title,
  choice,
  rationale,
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
  const [open, setOpen] = useState(false);
  const [walletId, setWalletId] = useState('');
  const [walletApi, setWalletApi] = useState<CardanoApiWallet>();
  const wallets =
    open && typeof window !== 'undefined'
      ? Object.entries(window.cardano ?? {}).filter(
          ([, extension]) =>
            typeof extension.enable === 'function' && !!extension.name,
        )
      : [];
  const selectedWallet =
    walletId || (wallets.length === 1 ? wallets[0][0] : '');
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

  const run = async () => {
    if (lock.current || !choice || receipt || !review.data) return;
    lock.current = true;
    setBusy('prepare');
    setProblem(undefined);
    try {
      const wallet =
        walletApi ??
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
        if (prepared.status === 'offer-self-pay') setFallback(true);
        else {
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
        choice: draftBallot?.choice ?? choice,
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
      if (outcome.status === 'offer-self-pay') setFallback(true);
      else if (outcome.status === 'rejected' || outcome.status === 'declined')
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
      <Button
        disabled={!review.data || !!busy || !validDonation || !selectedWallet}
        onClick={() => void run()}
      >
        {t(`vote.${buttonLabel}`)}
      </Button>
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
  return (
    <Modal
      open={open}
      onOpenChange={changeOpen}
      title={t(confirmed ? 'vote.confirmed' : 'vote.title')}
      size="preferences"
      focusTitle
      dismissible={!busy}
      hideCloseButton={!!busy || confirmed}
      trigger={
        hidden && !receipt ? undefined : (
          <Button fullWidth disabled={!receipt && (!choice || disabled)}>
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
      ) : (
        <div className="flex flex-col gap-3">
          <p className="type-label">
            {title} · {choice && t(`choice.${choice}`)}
          </p>
          {rationale ? (
            <p className="break-all">
              {t('review.rationale')}:{' '}
              <span className="font-mono">{rationale.url}</span>
            </p>
          ) : (
            <p>{t('review.noRationale')}</p>
          )}
          <p>{t('vote.public')}</p>
          {wallets.length === 0 ? (
            <Alert kind="warning" title={t('vote.noWallet')}>
              {null}
            </Alert>
          ) : null}
          {wallets.length > 1 ? (
            <RadioGroup
              disabled={!!busy}
              label={t('vote.wallet')}
              value={walletId}
              onValueChange={(id) =>
                change(() => {
                  setWalletId(id);
                  setWalletApi(undefined);
                })
              }
              options={wallets.map(([id, extension]) => ({
                value: id,
                label: extension.name,
              }))}
            />
          ) : null}
          {review.isPending && !receipt && (
            <p role="status">{t('vote.loading')}</p>
          )}
          {review.data && (
            <>
              {review.data.survey ? (
                <div>
                  <Checkbox
                    checked={includeSurvey}
                    disabled={!!busy}
                    onCheckedChange={(checked) =>
                      change(() => setIncludeSurvey(checked))
                    }
                    label={t('vote.includeSurvey')}
                  />
                  <p>
                    {t(`review.source.${review.data.survey.source}`)} ·{' '}
                    {t('vote.oneSignature')}
                  </p>
                </div>
              ) : (
                <p>{t('review.noSurvey')}</p>
              )}
              {fallback ||
              (!sponsored &&
                review.data.sponsorship.used <
                  review.data.sponsorship.limit) ? (
                <Alert kind="warning" title={t('vote.unavailable')}>
                  {null}
                </Alert>
              ) : null}
              <RadioGroup
                disabled={!!busy}
                label={t('vote.fee')}
                value={mode}
                onValueChange={(value) =>
                  change(() =>
                    setFeeMode(
                      value === 'sponsored' ? 'sponsored' : 'self-pay',
                    ),
                  )
                }
                options={[
                  ...(sponsored
                    ? [
                        {
                          value: 'sponsored',
                          label: t('vote.sponsored', {
                            current: review.data.sponsorship.used + 1,
                            limit: review.data.sponsorship.limit,
                          }),
                        },
                      ]
                    : []),
                  { value: 'self-pay', label: t('vote.selfPay') },
                ]}
              />
              {mode === 'self-pay' && (
                <>
                  <Checkbox
                    checked={donate}
                    disabled={!!busy}
                    onCheckedChange={(checked) =>
                      change(() => setDonate(checked))
                    }
                    label={t('vote.donate')}
                  />
                  {donate && (
                    <Field
                      label={t('vote.donation')}
                      value={donation}
                      disabled={!!busy}
                      onChange={(event) =>
                        change(() => setDonation(event.target.value))
                      }
                      error={
                        !validDonation ? t('vote.donationMinimum') : undefined
                      }
                    />
                  )}
                </>
              )}
            </>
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
