'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import {
  getRoleWallet,
  readGovernanceIdentity,
} from '@/auth/governanceSession';
import { useAuth } from '@/context/authContext';
import { VotingFeeChoice } from '@/components/governance/VotingFeeChoice';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { browserWallets } from '@/lib/cardano/browserWallets';
import {
  DRAFT_REVIEW_MS,
  donationLovelace,
  errorCode,
  prepareVotingFees,
  signVotingFees,
  submitFees,
  type FeeFallback,
  type FeeSelection,
} from '@/lib/cardano/votingCenterFees';
import type { CardanoApiWallet } from '@/models/wallet';
import {
  buildSurveyAnswer,
  type SurveyAnswerTransaction,
} from '@/services/requests/surveyBuilder';
import type { Survey } from '@/services/requests/surveyDetail';
import { SurveyWalletProgress } from './SurveyPublishOutcome';
import type { SurveyAnswerDraft } from './surveyAnswerDraft';

const timeNow = () => Date.now();

export function SurveyAnswerSubmit({
  survey,
  draft,
  onBusy,
  onConfirmed,
}: {
  survey: Survey;
  draft: SurveyAnswerDraft;
  onBusy: (busy: boolean) => void;
  onConfirmed: (hash: string) => void;
}) {
  const t = useTranslations('surveyDetail.answerSubmission');
  const transaction = useTranslations('surveyBuilder');
  const format = useFormatter();
  const [wallets] = useState(browserWallets);
  const { walletApi } = useAuth();
  const connectedWallet = getRoleWallet(draft.identity) ?? walletApi;
  const [unusableWallet, setUnusableWallet] = useState<CardanoApiWallet>();
  const preferred =
    connectedWallet !== unusableWallet ? connectedWallet : undefined;
  const governanceWallet = draft.identity.role !== 'keyholder';
  const [selection, setSelection] = useState<FeeSelection>({
    mode: 'self-pay',
  });
  const requiresCip95 =
    draft.identity.role === 'drep' || selection.mode === 'sponsored';
  const [fallback, setFallback] = useState<FeeFallback>();
  const [phase, setPhase] = useState<'preparing' | 'signing'>();
  const [problem, setProblem] = useState<
    | 'walletFailed'
    | 'cip95Required'
    | 'walletMismatch'
    | 'prepareFailed'
    | 'closed'
    | 'signFailed'
    | 'declined'
    | 'rejected'
    | 'expired'
  >();
  const [quote, setQuote] = useState<{
    build: SurveyAnswerTransaction;
    wallet: CardanoApiWallet;
    expiresAt: number;
  }>();
  const [sent, setSent] = useState<SurveyAnswerTransaction>();
  const active = useRef(false);
  const busy = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      onBusy(false);
    };
  }, [onBusy]);

  function start(next: 'preparing' | 'signing') {
    busy.current = true;
    onBusy(true);
    setPhase(next);
    setProblem(undefined);
  }
  function finish() {
    busy.current = false;
    if (active.current) {
      setPhase(undefined);
      onBusy(false);
    }
  }

  function offerSelfPay(code: FeeFallback) {
    setFallback(code);
    setQuote(undefined);
    setSelection((current) => ({ ...current, mode: 'self-pay' }));
  }

  async function walletProblem(wallet: CardanoApiWallet) {
    if ((await wallet.getNetworkId()) !== CONFIGURED_NETWORK_ID)
      return 'walletFailed';
    const { role, credential } = draft.identity;
    if (role !== 'drep' && role !== 'stakeholder' && role !== 'keyholder')
      return 'walletMismatch';
    if (
      requiresCip95 &&
      !(await wallet.getExtensions?.())?.some(({ cip }) => cip === 95)
    )
      return 'cip95Required';
    try {
      if (
        (await readGovernanceIdentity(wallet, role)).credential !== credential
      )
        return 'walletMismatch';
    } catch {
      return 'walletMismatch';
    }
  }

  async function prepare(
    connect: () => Promise<CardanoApiWallet>,
    reusing?: CardanoApiWallet,
  ) {
    if (busy.current) return;
    start('preparing');
    let wallet: CardanoApiWallet;
    try {
      wallet = await connect();
      const issue = await walletProblem(wallet);
      if (issue) {
        if (active.current) {
          if (reusing) setUnusableWallet(reusing);
          setProblem(issue);
        }
        finish();
        return;
      }
    } catch {
      if (active.current) {
        if (reusing) setUnusableWallet(reusing);
        setProblem('walletFailed');
      }
      finish();
      return;
    }
    try {
      const expiresAt = timeNow() + DRAFT_REVIEW_MS;
      const result = await prepareVotingFees(wallet, selection, (payment) => {
        if (!active.current) throw new Error('answer_review_closed');
        return buildSurveyAnswer(
          survey.tx_hash,
          survey.survey_index,
          draft,
          payment,
        );
      });
      if (!active.current) return;
      if (result.status === 'offer-self-pay') offerSelfPay(result.code);
      else
        setQuote({
          build: { ...result.draft, signing: 'wallet' },
          wallet,
          expiresAt,
        });
    } catch (error) {
      const code = errorCode(error);
      if (!active.current) return;
      if (
        (selection.mode === 'sponsored' &&
          [
            'not_delegated',
            'always_abstain',
            'always_no_confidence',
            'drep_not_registered',
            'drep_retired',
          ].some((reason) => code === reason)) ||
        (selection.donationAda !== undefined &&
          code === 'sponsorship_unavailable')
      ) {
        offerSelfPay('sponsorship_unavailable');
      } else {
        setProblem(
          code === 'survey_closed' || code === 'survey_already_cancelled'
            ? 'closed'
            : 'prepareFailed',
        );
      }
    } finally {
      finish();
    }
  }

  async function sign() {
    if (!quote || busy.current) return;
    if (timeNow() >= quote.expiresAt) {
      setQuote(undefined);
      setProblem('expired');
      return;
    }
    start('signing');
    try {
      const issue = await walletProblem(quote.wallet);
      if (!active.current) return;
      if (issue) {
        setQuote(undefined);
        setUnusableWallet(quote.wallet);
        setProblem(issue);
        return;
      }
      const result = await signVotingFees(
        quote.wallet,
        quote.build,
        (payload) => {
          if (!active.current) throw new Error('answer_review_closed');
          return submitFees(payload);
        },
      );
      if (!active.current) return;
      if (
        result.status === 'submitted' ||
        result.status === 'pending' ||
        result.status === 'confirmed'
      )
        setSent(quote.build);
      else if (result.status === 'offer-self-pay') offerSelfPay(result.code);
      else if (result.status === 'declined') setProblem('declined');
      else if (result.status === 'expired') {
        setQuote(undefined);
        setProblem('expired');
      } else if (result.status === 'rejected') {
        setQuote(undefined);
        setProblem('rejected');
      } else setProblem('signFailed');
    } catch {
      if (active.current) setProblem('signFailed');
    } finally {
      finish();
    }
  }

  if (sent)
    return (
      <SurveyWalletProgress
        build={sent}
        onConfirmed={onConfirmed}
        reset={() => {
          setSent(undefined);
          setQuote(undefined);
        }}
        copy={{
          submitted: t('submitted'),
          confirmed: null,
        }}
      />
    );
  let validDonation = true;
  if (selection.donationAda !== undefined) {
    try {
      donationLovelace(selection.donationAda);
    } catch {
      validDonation = false;
    }
  }
  return (
    <div className="space-y-3">
      <VotingFeeChoice
        value={selection}
        onChange={setSelection}
        fallback={fallback}
        creatorPays={!governanceWallet}
        disabled={Boolean(phase || quote) || (!preferred && !wallets.length)}
      />
      {problem && (
        <Alert
          kind="danger"
          title={problem === 'rejected' ? transaction('rejected') : t(problem)}
        >
          {null}
        </Alert>
      )}
      {phase && <p role="status">{t(phase)}</p>}
      {quote ? (
        <>
          <p>
            {t(quote.build.mode === 'sponsored' ? 'feeSponsored' : 'fee', {
              amount: format.number(
                Number(quote.build.feeLovelace) / 1_000_000,
                { maximumFractionDigits: 6 },
              ),
            })}
          </p>
          <Button
            type="button"
            disabled={Boolean(phase)}
            onClick={() => void sign()}
          >
            {t('sign')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={Boolean(phase)}
            onClick={() => {
              setQuote(undefined);
              setProblem(undefined);
            }}
          >
            {t('changeFee')}
          </Button>
        </>
      ) : preferred ? (
        <>
          <p>
            {t(
              draft.rationale
                ? 'prepareConnectedWithRationale'
                : 'prepareConnected',
            )}
          </p>
          <Button
            type="button"
            disabled={Boolean(phase) || !validDonation}
            onClick={() =>
              void prepare(() => Promise.resolve(preferred), preferred)
            }
          >
            {t('prepareFee')}
          </Button>
        </>
      ) : wallets.length ? (
        <>
          <p>{t(draft.rationale ? 'prepareWithRationale' : 'prepare')}</p>
          <div className="flex flex-wrap gap-2">
            {wallets.map(([id, extension]) => (
              <Button
                key={id}
                type="button"
                variant="secondary"
                disabled={Boolean(phase) || !validDonation}
                onClick={() =>
                  void prepare(() =>
                    extension.enable(
                      requiresCip95 ? { extensions: [{ cip: 95 }] } : undefined,
                    ),
                  )
                }
              >
                {t('wallet', { wallet: extension.name })}
              </Button>
            ))}
          </div>
        </>
      ) : (
        <p>{t('noWallet')}</p>
      )}
    </div>
  );
}
