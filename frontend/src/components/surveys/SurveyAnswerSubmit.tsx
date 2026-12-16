'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { browserWallets } from '@/lib/cardano/browserWallets';
import {
  DRAFT_REVIEW_MS,
  errorCode,
  signVotingFees,
  submitFees,
  walletFeeChoice,
} from '@/lib/cardano/votingCenterFees';
import type { CardanoApiWallet, CardanoBrowserWallet } from '@/models/wallet';
import {
  buildSurveyAnswer,
  type SurveyTransaction,
} from '@/services/requests/surveyBuilder';
import type { Survey } from '@/services/requests/surveyDetail';
import { SurveyWalletProgress } from './SurveyPublishOutcome';
import type { SurveyAnswerDraft } from './surveyAnswerDraft';

const timeNow = () => Date.now();

export function SurveyAnswerSubmit({
  survey,
  draft,
  onBusy,
}: {
  survey: Survey;
  draft: SurveyAnswerDraft;
  onBusy: (busy: boolean) => void;
}) {
  const t = useTranslations('surveyDetail.answerSubmission');
  const format = useFormatter();
  const [wallets] = useState(browserWallets);
  const [phase, setPhase] = useState<'preparing' | 'signing'>();
  const [problem, setProblem] = useState<
    | 'walletFailed'
    | 'prepareFailed'
    | 'closed'
    | 'signFailed'
    | 'declined'
    | 'expired'
  >();
  const [quote, setQuote] = useState<{
    build: SurveyTransaction;
    wallet: CardanoApiWallet;
    expiresAt: number;
  }>();
  const [sent, setSent] = useState<SurveyTransaction>();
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

  async function prepare(extension: CardanoBrowserWallet) {
    if (busy.current) return;
    start('preparing');
    let wallet: CardanoApiWallet;
    try {
      wallet = await extension.enable(
        draft.identity.role === 'keyholder'
          ? undefined
          : { extensions: [{ cip: 95 }] },
      );
      if ((await wallet.getNetworkId()) !== CONFIGURED_NETWORK_ID)
        throw new Error('wrong_network');
    } catch {
      if (active.current) setProblem('walletFailed');
      finish();
      return;
    }
    try {
      const payment = await walletFeeChoice(wallet, { mode: 'self-pay' });
      if (!active.current) return;
      const expiresAt = timeNow() + DRAFT_REVIEW_MS;
      const build = await buildSurveyAnswer(
        survey.tx_hash,
        survey.survey_index,
        draft,
        payment,
      );
      if (active.current) setQuote({ build, wallet, expiresAt });
    } catch (error) {
      const code = errorCode(error);
      if (active.current)
        setProblem(
          code === 'survey_closed' || code === 'survey_already_cancelled'
            ? 'closed'
            : 'prepareFailed',
        );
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
      else if (result.status === 'declined') setProblem('declined');
      else if (result.status === 'expired') {
        setQuote(undefined);
        setProblem('expired');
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
        reset={() => {
          setSent(undefined);
          setQuote(undefined);
        }}
        copy={{
          submitted: t('submitted'),
          confirmed: (
            <Alert kind="success" title={t('confirmed')}>
              <code className="wrap-anywhere">{sent.txHash}</code>
            </Alert>
          ),
        }}
      />
    );
  return (
    <div className="space-y-3">
      {problem && (
        <Alert kind="danger" title={t(problem)}>
          {null}
        </Alert>
      )}
      {phase && <p role="status">{t(phase)}</p>}
      {quote ? (
        <>
          <p>
            {t('fee', {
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
                disabled={Boolean(phase)}
                onClick={() => void prepare(extension)}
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
