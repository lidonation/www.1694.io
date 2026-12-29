'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { Money, moneyValues } from '@/components/formatting/Money';
import {
  getRoleWallet,
  readGovernanceIdentity,
} from '@/auth/governanceSession';
import { useAuth } from '@/context/authContext';
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionTrigger,
  AccordionPanel,
} from '@ui-sdk/react/accordion';
import { Alert } from '@/components/ui/Alert';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { browserWallets } from '@/lib/cardano/browserWallets';
import {
  DRAFT_REVIEW_MS,
  donationLovelace,
  errorCode,
  prepareVotingFees,
  surveyFeeFallback,
  signVotingFees,
  submitFees,
  walletFeeChoice,
  type FeeChoice,
  type FeeFallback,
  type FeeSelection,
} from '@/lib/cardano/votingCenterFees';
import type { CardanoApiWallet } from '@/models/wallet';
import {
  buildSurveyAnswer,
  type SurveyAnswerTransaction,
} from '@/services/requests/surveyBuilder';
import type { Survey } from '@/services/requests/surveyDetail';
import { useOpenTransaction } from '@/hooks/useOpenTransaction';
import { SurveyOfflineSigning } from './SurveyOfflineSigning';
import type { SurveyAnswerDraft } from './surveyAnswerDraft';

const timeNow = () => Date.now();

export function SurveyAnswerSubmit({
  survey,
  draft,
  onBusy,
  children,
  single,
  onChoice,
  disclosure,
}: {
  survey: Survey;
  draft: SurveyAnswerDraft;
  children: React.ReactNode;
  single?: { index: number; selected: number; choices: string[] };
  onChoice: (index: number, choice: number) => void;
  disclosure: string;
  onBusy: (busy: boolean) => void;
}) {
  const t = useTranslations('surveyDetail.answerSubmission');
  const f = useTranslations('votingFees');
  const [step, setStep] = useState(0);
  const [amount, setAmount] = useState('');
  const [walletName, setWalletName] = useState('');
  const triggers = useRef<Array<HTMLButtonElement | null>>([]);
  useEffect(() => {
    if (step > 0) triggers.current[step]?.focus();
  }, [step]);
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
  const offlineAvailable = draft.identity.role === 'drep';
  const [signWith, setSignWith] = useState<'wallet' | 'offline'>('wallet');
  const offline = offlineAvailable && signWith === 'offline';
  const [offlineBuild, setOfflineBuild] = useState<{
    build: Extract<SurveyAnswerTransaction, { signing: 'offline' }>;
    wallet?: CardanoApiWallet;
    payOffline?: boolean;
  }>();
  const [payAddress, setPayAddress] = useState('');
  // 1694.io pays and nothing is donated, so no wallet has anything to fund or sign.
  const offlineNoWallet =
    offline &&
    selection.mode === 'sponsored' &&
    selection.donationAda === undefined;
  // An offline DRep proves the key with its own signature, so the wallet only funds.
  const requiresCip95 =
    !offline &&
    (draft.identity.role === 'drep' || selection.mode === 'sponsored');
  const [fallback, setFallback] = useState<FeeFallback>();
  const [phase, setPhase] = useState<'preparing' | 'signing'>();
  const [problem, setProblem] = useState<
    | 'walletFailed'
    | 'cip95Required'
    | 'walletMismatch'
    | 'prepareFailed'
    | 'fundsInsufficient'
    | 'fundsUnconfirmed'
    | 'closed'
    | 'signFailed'
    | 'declined'
    | 'rejected'
    | 'expired'
  >();
  const [problemCode, setProblemCode] = useState<string>();
  const [quote, setQuote] = useState<{
    build: SurveyAnswerTransaction;
    wallet: CardanoApiWallet;
    expiresAt: number;
  }>();
  const openTransaction = useOpenTransaction();
  const onSent = (hash: string) =>
    openTransaction({
      fees: true,
      transactions: [{ hash }],
      subject: {
        kind: 'poll',
        survey: {
          tx: survey.tx_hash,
          index: survey.survey_index,
          title: survey.title ?? null,
        },
        role: draft.identity.role,
        credential: draft.identity.credential,
        sealed: survey.submission_mode === 1,
        answer:
          survey.submission_mode === 1 || !single
            ? null
            : single.choices[single.selected],
      },
    });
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
    setProblemCode(undefined);
  }
  function finish() {
    busy.current = false;
    if (active.current) {
      setPhase(undefined);
      onBusy(false);
    }
  }

  function offerSelfPay(code: FeeFallback) {
    setStep(1);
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
    if (offline) return undefined;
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

  function prepareProblem(code: unknown) {
    if (code === 'survey_closed' || code === 'survey_already_cancelled')
      setProblem('closed');
    else if (code === 'wallet_funding_insufficient')
      setProblem('fundsInsufficient');
    else if (code === 'invalid_wallet_funding') setProblem('fundsUnconfirmed');
    else {
      setProblem('prepareFailed');
      setProblemCode(typeof code === 'string' ? code : undefined);
    }
  }

  async function prepare(
    connect?: () => Promise<CardanoApiWallet>,
    reusing?: CardanoApiWallet,
  ) {
    if (busy.current) return;
    start('preparing');
    let wallet: CardanoApiWallet | undefined;
    try {
      wallet = connect ? await connect() : undefined;
      const issue = wallet && (await walletProblem(wallet));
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
      let built: SurveyAnswerTransaction | undefined;
      const build = (payment: FeeChoice) => {
        if (!active.current) throw new Error('answer_review_closed');
        return buildSurveyAnswer(
          survey.tx_hash,
          survey.survey_index,
          draft,
          payment,
          ...(offline ? (['offline'] as const) : []),
        ).then((answer) => (built = answer));
      };
      const result = wallet
        ? await prepareVotingFees(wallet, selection, build)
        : {
            status: 'review' as const,
            draft: await build(await walletFeeChoice(undefined, selection)),
          };
      if (!active.current) return;
      if (result.status === 'offer-self-pay') offerSelfPay(result.code);
      else if (built?.signing === 'offline') {
        setOfflineBuild({ build: built, wallet });
      } else if (wallet) {
        setStep(4);
        setQuote({
          build: { ...result.draft, signing: 'wallet' },
          wallet,
          expiresAt,
        });
      }
    } catch (error) {
      const code = errorCode(error);
      if (!active.current) return;
      const payYourself = surveyFeeFallback(selection, code);
      if (payYourself) offerSelfPay(payYourself);
      else prepareProblem(code);
    } finally {
      finish();
    }
  }

  async function prepareFromAddress() {
    const offlineAddress = payAddress.trim();
    if (!offlineAddress || busy.current) return;
    start('preparing');
    try {
      const built = await buildSurveyAnswer(
        survey.tx_hash,
        survey.survey_index,
        draft,
        {
          offlineAddress,
          ...(selection.donationAda !== undefined
            ? { donationLovelace: donationLovelace(selection.donationAda) }
            : {}),
        },
        'offline',
      );
      if (!active.current) return;
      if (built.signing === 'offline')
        setOfflineBuild({ build: built, payOffline: true });
      else setProblem('prepareFailed');
    } catch (error) {
      if (!active.current) return;
      prepareProblem(errorCode(error));
    } finally {
      finish();
    }
  }

  async function sign() {
    if (!quote || busy.current) return;
    if (timeNow() >= quote.expiresAt) {
      setStep(3);
      setQuote(undefined);
      setProblem('expired');
      return;
    }
    start('signing');
    try {
      const issue = await walletProblem(quote.wallet);
      if (!active.current) return;
      if (issue) {
        setStep(3);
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
      // Sent is sent: it is followed even if the review closed meanwhile.
      if (
        result.status === 'submitted' ||
        result.status === 'pending' ||
        result.status === 'confirmed'
      )
        onSent(quote.build.txHash);
      else if (!active.current) return;
      else if (result.status === 'offer-self-pay') offerSelfPay(result.code);
      else if (result.status === 'declined') setProblem('declined');
      else if (result.status === 'expired') {
        setStep(3);
        setQuote(undefined);
        setProblem('expired');
      } else if (result.status === 'rejected') {
        setStep(3);
        setQuote(undefined);
        setProblem('rejected');
      } else setProblem('signFailed');
    } catch {
      if (active.current) setProblem('signFailed');
    } finally {
      finish();
    }
  }

  if (offlineBuild)
    return (
      <SurveyOfflineSigning
        build={offlineBuild.build}
        credential={draft.identity.credential}
        wallet={offlineBuild.wallet}
        preferOfflinePayment={offlineBuild.payOffline}
        title={t('offlineTitle')}
        note={t('offlineSent')}
        onSent={onSent}
        reset={() => {
          setOfflineBuild(undefined);
          setStep(3);
        }}
      />
    );

  // A DRep can still sign and pay offline without any browser wallet.
  if (!offlineAvailable && !preferred && !wallets.length && !quote && !problem)
    return (
      <>
        {children}
        <p>{disclosure}</p>
        <p>{t('noWallet')}</p>
      </>
    );
  const go = (next: number) => {
    if (busy.current) return;
    setQuote(undefined);
    setProblem(undefined);
    setStep(next);
  };
  const donate = (donationAda?: string) => {
    setSelection({ ...selection, donationAda });
    go(3);
  };
  let valid = false;
  if (amount) {
    try {
      donationLovelace(amount);
      valid = true;
    } catch {
      valid = false;
    }
  }
  const pay = (mode: FeeSelection['mode']) => {
    setSelection({ mode });
    setAmount('');
    go(2);
  };
  const payer = selection.mode === 'sponsored' ? f('sponsored') : f('selfPay');
  const donation = selection.donationAda ? (
    <Money value={selection.donationAda} context="plain" tooltip={false} />
  ) : (
    t('skipDonation')
  );
  const rows = [
    {
      label: t('answers'),
      summary:
        single?.choices[single.selected] ?? format.number(draft.answers.length),
      content: (
        <>
          {children}
          <p className="text-text-secondary type-body-small">{disclosure}</p>
          {single ? (
            <div className="gap-space-2 grid grid-cols-2">
              {single.choices.map((choice, i) => (
                <Button
                  type="button"
                  key={i}
                  {...(i === single.selected
                    ? { variant: 'primary' as const }
                    : { variant: 'secondary' as const })}
                  aria-pressed={i === single.selected}
                  onClick={() => {
                    onChoice(single.index, i);
                    go(1);
                  }}
                >
                  {choice}
                </Button>
              ))}
            </div>
          ) : (
            <Button type="button" onClick={() => go(1)}>
              {t('next')}
            </Button>
          )}
        </>
      ),
    },
    {
      label: f('title'),
      summary: payer,
      content: (
        <>
          {fallback && <p role="status">{f(fallback)}</p>}
          <div className="gap-space-2 flex flex-wrap">
            {governanceWallet && !fallback && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => pay('sponsored')}
              >
                {f('sponsored')}
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              onClick={() => pay('self-pay')}
            >
              {f('selfPay')}
            </Button>
          </div>
        </>
      ),
    },
    {
      label: f('donate'),
      summary: donation,
      content: (
        <>
          <div className="gap-space-2 flex flex-wrap">
            <Button type="button" variant="secondary" onClick={() => donate()}>
              {t('skipDonation')}
            </Button>
            {['2', '5', '10'].map((v) => (
              <Button
                type="button"
                key={v}
                variant="secondary"
                onClick={() => donate(v)}
              >
                <Money value={v} context="plain" tooltip={false} />
              </Button>
            ))}
          </div>
          <details>
            <summary className="text-action-primary cursor-pointer">
              {t('custom')}
            </summary>
            <label className="gap-space-1 grid">
              {f('amount')}
              <input
                className="p-space-2 rounded-small border"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                aria-invalid={!!amount && !valid}
              />
            </label>
            {amount && !valid && <p>{f('invalidDonation')}</p>}
            <Button
              type="button"
              disabled={!valid}
              onClick={() => donate(amount)}
            >
              {t('next')}
            </Button>
          </details>
        </>
      ),
    },
    {
      label: t('walletStep'),
      summary: walletName,
      content: (
        <>
          {offlineAvailable && (
            <fieldset className="mb-space-4 gap-space-2 flex flex-col">
              <legend className="type-label mb-space-2">{t('signWith')}</legend>
              <div className="gap-space-2 flex flex-col items-start">
                {(['wallet', 'offline'] as const).map((choice) => (
                  <Button
                    key={choice}
                    type="button"
                    {...(signWith === choice
                      ? { variant: 'primary' as const }
                      : { variant: 'secondary' as const })}
                    aria-pressed={signWith === choice}
                    disabled={Boolean(phase)}
                    onClick={() => setSignWith(choice)}
                  >
                    {t(
                      choice === 'wallet'
                        ? 'signWithWallet'
                        : 'signWithOffline',
                    )}
                  </Button>
                ))}
              </div>
              {offline && (
                <p className="text-text-secondary type-body-small">
                  {t(offlineNoWallet ? 'offlineSponsoredHelp' : 'offlineHelp')}
                </p>
              )}
            </fieldset>
          )}
          {offlineNoWallet ? (
            <Button
              type="button"
              disabled={Boolean(phase)}
              onClick={() => {
                setWalletName(t('noWalletNeeded'));
                void prepare();
              }}
            >
              {t('prepareOffline')}
            </Button>
          ) : preferred ? (
            <>
              <p>
                {offline
                  ? t('offlinePayWallet')
                  : t(
                      draft.rationale
                        ? 'prepareConnectedWithRationale'
                        : 'prepareConnected',
                    )}
              </p>
              <OnlineButton
                type="button"
                disabled={Boolean(phase)}
                onClick={() => {
                  setWalletName(t('connected'));
                  void prepare(() => Promise.resolve(preferred), preferred);
                }}
              >
                {t('prepareFee')}
              </OnlineButton>
            </>
          ) : wallets.length ? (
            <>
              <p>
                {offline
                  ? t('offlinePayWallet')
                  : t(draft.rationale ? 'prepareWithRationale' : 'prepare')}
              </p>
              <div className="gap-space-2 flex flex-wrap">
                {wallets.map(([id, extension]) => {
                  const label = wallets.some(
                    ([other, w]) => other !== id && w.name === extension.name,
                  )
                    ? `${extension.name} (${id})`
                    : extension.name;
                  return (
                    <OnlineButton
                      key={id}
                      type="button"
                      variant="secondary"
                      disabled={Boolean(phase)}
                      onClick={() => {
                        setWalletName(label);
                        void prepare(() =>
                          extension.enable(
                            requiresCip95
                              ? { extensions: [{ cip: 95 }] }
                              : undefined,
                          ),
                        );
                      }}
                    >
                      {t('wallet', { wallet: label })}
                    </OnlineButton>
                  );
                })}
              </div>
            </>
          ) : (
            <p>{t('noWallet')}</p>
          )}
          {offline && selection.mode === 'self-pay' && (
            <details className="mt-space-3">
              <summary className="text-action-primary cursor-pointer">
                {t('payOffline')}
              </summary>
              <div className="mt-space-2 gap-space-2 grid">
                <p className="text-text-secondary type-body-small">
                  {t('payOfflineHelp')}
                </p>
                <label className="gap-space-1 grid">
                  {t('paymentAddress')}
                  <input
                    className="p-space-2 rounded-small type-mono border"
                    autoComplete="off"
                    spellCheck={false}
                    value={payAddress}
                    onChange={(event) => setPayAddress(event.target.value)}
                  />
                </label>
                <div>
                  <Button
                    type="button"
                    disabled={Boolean(phase) || !payAddress.trim()}
                    onClick={() => {
                      setWalletName(t('paymentAddress'));
                      void prepareFromAddress();
                    }}
                  >
                    {t('prepareOffline')}
                  </Button>
                </div>
              </div>
            </details>
          )}
        </>
      ),
    },
    {
      label: t('confirm'),
      summary: '',
      content: quote && (
        <>
          {children}
          <p>
            {t.rich(
              quote.build.mode === 'sponsored' ? 'feeSponsored' : 'fee',
              moneyValues({
                amount: { lovelace: quote.build.feeLovelace, context: 'plain' },
              }),
            )}
          </p>
          <p>{donation}</p>
          <p className="text-text-secondary type-body-small">{disclosure}</p>
          <Button
            type="button"
            fullWidth
            disabled={!!phase}
            onClick={() => void sign()}
          >
            {t('sign')}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={!!phase}
            onClick={() => go(1)}
          >
            {t('changeFee')}
          </Button>
        </>
      ),
    },
  ];
  return (
    <>
      <p className="text-text-secondary type-body-small">{t('hint')}</p>
      <Accordion
        value={[String(step)]}
        collapsible={false}
        disabled={!!phase}
        onValueChange={([v]) => {
          if (v !== undefined && Number(v) < step) go(Number(v));
        }}
      >
        {rows.map(({ label, summary, content }, i) => (
          <AccordionItem
            className="border-border-subtle border-t"
            key={label}
            value={String(i)}
            disabled={i > step}
          >
            <AccordionHeader>
              <AccordionTrigger
                ref={(node) => {
                  triggers.current[i] = node;
                }}
                className="gap-space-3 py-space-4 flex w-full items-center text-start font-semibold focus-visible:outline"
              >
                <span
                  aria-hidden="true"
                  className={`rounded-pill grid size-8 shrink-0 place-items-center ${i === step ? 'bg-action-primary text-action-on-primary' : i < step ? 'bg-status-success-bg text-status-success' : 'bg-surface-sunken'}`}
                >
                  {i < step ? '✓' : i + 1}
                </span>
                {label}{' '}
                {i < step && (
                  <span className="text-text-secondary type-body-small ms-auto max-w-[45%] text-end">
                    {summary}
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className={`${i >= step ? 'ms-auto' : ''} size-2 shrink-0 border-r-2 border-b-2 ${i === step ? 'rotate-225' : 'rotate-45'}`}
                />
              </AccordionTrigger>
            </AccordionHeader>
            <AccordionPanel className="space-y-space-3 pb-space-4">
              {step === i && (
                <>
                  {content}
                  {problem && (
                    <Alert
                      kind="danger"
                      title={
                        problem === 'rejected'
                          ? transaction('rejected')
                          : t(problem)
                      }
                    >
                      {problemCode ? (
                        <code className="type-caption">{problemCode}</code>
                      ) : null}
                    </Alert>
                  )}
                  {phase && <p role="status">{t(phase)}</p>}
                </>
              )}
            </AccordionPanel>
          </AccordionItem>
        ))}
      </Accordion>
    </>
  );
}
