'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import type { GovernanceIdentity } from '@/auth/governanceSession';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { browserWallets } from '@/lib/cardano/browserWallets';
import {
  errorCode,
  signVotingFees,
  walletFeeChoice,
} from '@/lib/cardano/votingCenterFees';
import type { CardanoApiWallet, CardanoBrowserWallet } from '@/models/wallet';
import {
  cancelSurvey,
  type SurveyTransaction,
} from '@/services/requests/surveyBuilder';
import type { Survey } from '@/services/requests/surveyDetail';
import { useOpenTransaction } from '@/hooks/useOpenTransaction';
import { useReceipts } from '@/hooks/useReceipts';
import { transactionPath } from '@/lib/transactions/receipts';
import { surveyCancellationReceipt } from '@/lib/transactions/surveyReceipts';
import { SurveyOfflineSigning } from './SurveyOfflineSigning';

type Problem =
  | 'walletFailed'
  | 'buildFailed'
  | 'closed'
  | 'notOwner'
  | 'alreadyCancelled'
  | 'declined'
  | 'signFailed'
  | 'retry'
  | 'rejected'
  | 'expired';

function AwaitingIndex() {
  const t = useTranslations('surveyCancellation');
  const { refresh } = useRouter();
  const [checking, start] = useTransition();
  useEffect(() => {
    refresh();
    let attempts = 0;
    const timer = window.setInterval(() => {
      refresh();
      if (++attempts === 6) window.clearInterval(timer);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [refresh]);
  return (
    <div className="space-y-space-2">
      <Alert kind="info" title={t('confirmed')}>
        {t('indexing')}
      </Alert>
      <Button
        variant="secondary"
        type="button"
        disabled={checking}
        onClick={() => start(refresh)}
      >
        {t('checkAgain')}
      </Button>
    </div>
  );
}

export function SurveyCancellation({
  survey,
  ownerKey,
  identity,
  mayCancel,
}: {
  survey: Survey;
  ownerKey: string;
  identity: GovernanceIdentity;
  mayCancel: boolean;
}) {
  const t = useTranslations('surveyCancellation');
  const tracker = useTranslations('transactionTracker');
  const { refresh } = useRouter();
  const [open, setOpen] = useState(false);
  const [wallets, setWallets] = useState<ReturnType<typeof browserWallets>>([]);
  const [wallet, setWallet] = useState<CardanoApiWallet>();
  const [phase, setPhase] = useState<'connecting' | 'preparing' | 'signing'>();
  const [problem, setProblem] = useState<Problem>();
  const [outcome, setOutcome] =
    useState<Extract<SurveyTransaction, { signing: 'offline' }>>();
  const sent = surveyCancellationReceipt(useReceipts(), survey);
  const openTransaction = useOpenTransaction();
  const onSent = (hash: string) =>
    openTransaction({
      fees: true,
      transactions: [{ hash }],
      subject: {
        kind: 'cancellation',
        survey: {
          tx: survey.tx_hash,
          index: survey.survey_index,
          title: survey.title ?? null,
        },
      },
    });
  const working = useRef(false);
  const actionRef = useRef<HTMLDivElement>(null);
  const finalRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (outcome) finalRef.current?.focus();
  }, [outcome]);

  function changeOpen(next: boolean) {
    if (working.current) return;
    if (next) {
      setWallet(undefined);
      setWallets(browserWallets());
      setProblem(undefined);
    }
    setOpen(next);
  }

  async function connect(extension: CardanoBrowserWallet) {
    if (working.current) return;
    working.current = true;
    setPhase('connecting');
    setProblem(undefined);
    try {
      const api = await extension.enable(
        identity.role === 'drep' ||
          identity.role === 'stakeholder' ||
          identity.role === 'delegator'
          ? { extensions: [{ cip: 95 }] }
          : undefined,
      );
      if ((await api.getNetworkId()) !== CONFIGURED_NETWORK_ID)
        throw new Error('wrong_network');
      setWallet(api);
    } catch {
      setProblem('walletFailed');
    } finally {
      setPhase(undefined);
      working.current = false;
    }
  }

  async function confirm() {
    if (!wallet || !mayCancel || working.current) return;
    working.current = true;
    setPhase('preparing');
    setProblem(undefined);
    try {
      const payment = await walletFeeChoice(wallet, { mode: 'self-pay' });
      // The owner, survey or eligibility can change while preparation is pending.
      if (!actionRef.current) return;
      const build = await cancelSurvey(
        survey.tx_hash,
        survey.survey_index,
        payment,
      );
      if (!actionRef.current) return;
      if (build.signing === 'wallet') {
        setPhase('signing');
        const { status } = await signVotingFees(wallet, build);
        if (
          status !== 'pending' &&
          status !== 'submitted' &&
          status !== 'confirmed'
        ) {
          setProblem(
            status === 'declined' ||
              status === 'retry' ||
              status === 'expired' ||
              status === 'rejected'
              ? status
              : 'signFailed',
          );
          return;
        }
      }
      setOpen(false);
      if (build.signing === 'offline') setOutcome(build);
      else onSent(build.txHash);
    } catch (error) {
      switch (errorCode(error)) {
        case 'not_survey_owner':
          setProblem('notOwner');
          break;
        case 'survey_closed':
          setProblem('closed');
          break;
        case 'survey_already_cancelled':
          setProblem('alreadyCancelled');
          refresh();
          break;
        default:
          setProblem('buildFailed');
      }
    } finally {
      setPhase(undefined);
      working.current = false;
    }
  }

  if (outcome && wallet) {
    return (
      <div
        className="my-space-4 space-y-space-3"
        ref={finalRef}
        tabIndex={-1}
        aria-label={t('progress')}
      >
        <SurveyOfflineSigning
          build={outcome}
          wallet={wallet}
          credential={identity.credential}
          note={t('offline')}
          onSent={onSent}
          reset={() => {
            setOutcome(undefined);
            refresh();
          }}
        />
      </div>
    );
  }
  if (sent)
    return (
      <div className="my-space-4 space-y-space-3">
        {sent.landed ? <AwaitingIndex /> : <p>{t('submitted')}</p>}
        <Button variant="secondary" href={transactionPath(sent.hash)}>
          {tracker('open')}
        </Button>
      </div>
    );
  if (!mayCancel) return <p className="mb-space-4">{t('closed')}</p>;

  return (
    <div ref={actionRef} className="mb-space-4">
      <Modal
        open={open}
        onOpenChange={changeOpen}
        title={t('title')}
        focusTitle
        hideCloseButton
        largeTargets
        dismissible={!phase}
        trigger={
          <Button type="button" variant="secondary">
            {t('cancel')}
          </Button>
        }
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={Boolean(phase)}
              onClick={() => changeOpen(false)}
            >
              {t('keep')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!wallet || Boolean(phase)}
              pending={phase === 'preparing' || phase === 'signing'}
              pendingLabel={phase === 'signing' ? t('signing') : t('preparing')}
              onClick={() => void confirm()}
            >
              {t('cancel')}
            </Button>
          </>
        }
      >
        <div className="space-y-space-3">
          <p>
            {survey.answers_received === undefined
              ? t('effectUnknown')
              : t('effect', { count: survey.answers_received })}
          </p>
          <p className="wrap-anywhere">
            {t.rich('owner', {
              key: ownerKey,
              code: (chunks) => <code>{chunks}</code>,
            })}
          </p>
          <p>{t('payer')}</p>
          {!wallet && (
            <div className="space-y-space-2">
              <p>{t(wallets.length ? 'chooseWallet' : 'noWallet')}</p>
              {wallets.map(([id, extension]) => (
                <Button
                  key={id}
                  type="button"
                  variant="secondary"
                  disabled={Boolean(phase)}
                  onClick={() => void connect(extension)}
                >
                  {extension.name}
                </Button>
              ))}
              {phase === 'connecting' && <p role="status">{t('connecting')}</p>}
            </div>
          )}
          {problem && (
            <Alert kind="danger" title={t(problem)}>
              {null}
            </Alert>
          )}
        </div>
      </Modal>
    </div>
  );
}
