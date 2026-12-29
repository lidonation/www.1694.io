'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { Money } from '@/components/formatting/Money';
import type { GovernanceSession } from '@/auth/governanceSession';
import { VotingFeeChoice } from '@/components/governance/VotingFeeChoice';
import { openWalletMenu } from '@/components/roles/roleMenu';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Field } from '@/components/ui/Field';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { SelectButton } from '@/components/ui/SelectButton';
import { useGovernanceSession } from '@/components/votingCenter/useVotingCenter';
import { CONFIGURED_NETWORK_ID } from '@/constants';
import { useEpochParamsQuery } from '@/hooks/useEpochParamsQuery';
import { browserWallets } from '@/lib/cardano/browserWallets';
import {
  errorCode,
  signVotingFees,
  walletFeeChoice,
  type FeeChoice,
  type FeeSelection,
} from '@/lib/cardano/votingCenterFees';
import {
  byteLength,
  closeSettings,
  closesAt,
  defaultQuestion,
  estimatedEpoch,
  INLINE_LABEL_BYTES,
  MAX_QUESTIONS,
  MAX_TEXT_BYTES,
  questionIssue,
  questionLabels,
  type DraftQuestion,
  type QuestionType,
  type SurveyDraft,
} from '@/lib/surveyBuilder';
import type { CardanoApiWallet, CardanoBrowserWallet } from '@/models/wallet';
import {
  buildSurvey,
  measureSurvey,
  type SurveyBuild,
  type SurveyMeasure,
} from '@/services/requests/surveyBuilder';
import type { SurveyQuestion } from '@/services/requests/surveyDetail';
import { SurveyQuestions } from './SurveyPanels';
import { SurveyInteger, SurveyQuestionEditor } from './SurveyQuestionEditor';
import { useOpenTransaction } from '@/hooks/useOpenTransaction';
import {
  readSentSurveyDraft,
  saveSentSurveyDraft,
  type SentSurveyDraft,
} from '@/lib/sentSurveyDraft';
import { SurveyOfflineSigning } from './SurveyOfflineSigning';
import { surveyRoleKeys } from './surveyRows';

const surveyList = '/cardano-governance-surveys';
const steps = [
  'about',
  'eligibility',
  'questions',
  'closing',
  'linkAction',
  'review',
] as const;
const types = [1, 2, 3, 4, 5, 6] as const;
const roleIds = [0, 1, 2, 3, 4] as const;

function localMinute(timestamp: number) {
  const roundedUp = Math.ceil(timestamp / 60_000) * 60_000;
  const offset = new Date(roundedUp).getTimezoneOffset() * 60_000;
  return new Date(roundedUp - offset).toISOString().slice(0, 16);
}
type Entry = { id: number; question: DraftQuestion };
type Measurement = {
  key: string;
  wallet: CardanoApiWallet;
  size?: SurveyMeasure;
  payment?: FeeChoice;
  failed?: boolean;
};

function previewQuestion(q: DraftQuestion, index: number): SurveyQuestion {
  const options = 'options' in q ? q.options : null;
  const spec =
    q.type === 2
      ? { minSelections: q.min, maxSelections: q.max }
      : q.type === 3
        ? { minRanked: q.min, maxRanked: q.max }
        : q.type === 4
          ? { min: q.min, max: q.max, step: q.step }
          : q.type === 5
            ? { budget: q.budget }
            : q.type === 6
              ? { scale: q.scale, requireAll: q.requireAll }
              : undefined;
  return {
    question_index: index,
    type_tag: q.type,
    required: q.required,
    prompt: q.prompt,
    options,
    option_count: options?.length ?? null,
    spec,
  };
}

function useMeasurement(
  key: string,
  wallet: CardanoApiWallet | undefined,
  donationAda: string | undefined,
) {
  const [result, setResult] = useState<Measurement>();
  useEffect(() => {
    if (!key || !wallet) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { survey } = JSON.parse(key) as { survey: SurveyDraft };
        const payment = await walletFeeChoice(wallet, {
          mode: 'self-pay',
          donationAda,
        });
        if (controller.signal.aborted) return;
        const size = await measureSurvey(survey, payment, controller.signal);
        if (!controller.signal.aborted)
          setResult({ key, wallet, size, payment });
      } catch {
        if (!controller.signal.aborted)
          setResult({ key, wallet, failed: true });
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, wallet, donationAda]);
  return result?.key === key && result.wallet === wallet ? result : undefined;
}

/** `draftHash` names the refused transaction whose draft comes back. */
export function SurveyBuilder({ draftHash }: { draftHash?: string }) {
  const t = useTranslations('surveyBuilder');
  const session = useGovernanceSession();
  return (
    <div className="space-y-space-5 py-space-5 pb-space-7">
      <Button href={surveyList} variant="text">
        {t('backToSurveys')}
      </Button>
      <h1 className="type-title-xl">{t('create')}</h1>
      {session.isPending ? (
        <p role="status">{t('checking')}</p>
      ) : session.isError ? (
        <Alert kind="danger" title={t('statusFailed')}>
          <Button type="button" onClick={() => void session.refetch()}>
            {t('checkAgain')}
          </Button>
        </Alert>
      ) : !session.data ? (
        <Alert kind="info" title={t('signInRequired')}>
          <Button type="button" onClick={() => openWalletMenu('roles')}>
            {t('signInRoles')}
          </Button>
        </Alert>
      ) : (
        <Wizard
          key={`${session.data.role}:${session.data.credential}`}
          session={session.data}
          saved={draftHash ? readSentSurveyDraft(draftHash) : null}
        />
      )}
    </div>
  );
}

function Wizard({
  session,
  saved,
}: {
  session: GovernanceSession;
  saved: SentSurveyDraft | null;
}) {
  const t = useTranslations('surveyBuilder');
  const roleText = useTranslations('surveyList.roleOption');
  const format = useFormatter();
  const now = useNow({ updateInterval: 30_000 });
  const current = estimatedEpoch(now.getTime());
  const { epochParams } = useEpochParamsQuery();
  const actionLifetime = Number(epochParams?.gov_action_lifetime);
  const [step, setStep] = useState(saved ? steps.length - 1 : 0);
  const [title, setTitle] = useState(saved?.title ?? '');
  const [description, setDescription] = useState(saved?.description ?? '');
  const [roles, setRoles] = useState<number[]>(saved?.roles ?? []);
  const [entries, setEntries] = useState<Entry[]>(
    () => saved?.questions.map((question, id) => ({ id, question })) ?? [],
  );
  const nextId = useRef(saved?.questions.length ?? 0);
  const [type, setType] = useState<QuestionType>(1);
  const [end, setEnd] = useState(saved?.end);
  const [sealed, setSealed] = useState(saved?.sealed ?? false);
  const [opening, setOpening] = useState(saved?.opening ?? '');
  const [linked, setLinked] = useState(saved?.linked ?? false);
  const [fee, setFee] = useState<FeeSelection>({ mode: 'self-pay' });
  const [wallet, setWallet] = useState<CardanoApiWallet>();
  const [wallets, setWallets] = useState<ReturnType<typeof browserWallets>>();
  const [connecting, setConnecting] = useState(false);
  const [walletFailed, setWalletFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<
    | 'buildFailed'
    | 'declined'
    | 'retry'
    | 'failed'
    | 'rejected'
    | 'expired'
    | 'reviewChanged'
  >();
  const [outcome, setOutcome] =
    useState<Extract<SurveyBuild, { signing: 'offline' }>>();
  const [prepared, setPrepared] = useState<{
    key: string;
    wallet: CardanoApiWallet;
    build: SurveyBuild;
  }>();
  const [estimateVersion, setEstimateVersion] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const working = useRef(false);
  const questions = entries.map(({ question }) => question);
  const aboutValid =
    !!title.trim() &&
    byteLength(title) <= MAX_TEXT_BYTES &&
    byteLength(description) <= MAX_TEXT_BYTES;
  const questionsValid =
    questions.length > 0 &&
    questions.every((question) => !questionIssue(question));
  const close = closeSettings({
    current,
    actionLifetime,
    end: end ?? current + 1,
    linked,
    sealed,
    opening,
  });
  const survey =
    aboutValid && roles.length > 0 && questionsValid && close.wire
      ? { title, description, roles, questions, ...close.wire }
      : undefined;
  const key = survey
    ? JSON.stringify({
        survey,
        current,
        actionLifetime,
        donationAda: fee.donationAda,
        estimateVersion,
      })
    : '';
  const measured = useMeasurement(key, wallet, fee.donationAda);
  const reviewedBuild =
    prepared?.key === key && prepared.wallet === wallet
      ? prepared.build
      : undefined;
  const figures =
    reviewedBuild && measured?.size
      ? {
          ...measured.size,
          ...reviewedBuild.size,
          feeLovelace: reviewedBuild.feeLovelace,
        }
      : measured?.size;
  const feeLovelace = figures?.feeLovelace;
  const tooLarge = figures && !figures.fits;
  const external =
    figures?.external ||
    questions.some((question) =>
      questionLabels(question).some(
        (label) => byteLength(label) > INLINE_LABEL_BYTES,
      ),
    );
  const review = step === steps.length - 1;
  const allowed = [
    aboutValid,
    roles.length > 0,
    questionsValid,
    linked || !!close.wire,
    !!close.wire,
  ][step];
  const date = (timestamp: number) =>
    format.dateTime(new Date(timestamp), {
      timeZone: 'UTC',
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  const canPublish =
    figures?.fits &&
    figures.endEpoch === close.end &&
    figures.submitActionInEpoch === close.submission &&
    figures.feeLovelace !== null &&
    figures.size <= figures.max;

  function navigate(next: number) {
    setStep(next);
    setPrepared(undefined);
    requestAnimationFrame(() => {
      heading.current?.focus();
    });
  }
  function updateQuestion(id: number, question: DraftQuestion) {
    setEntries((previous) =>
      previous.map((entry) => (entry.id === id ? { id, question } : entry)),
    );
  }
  function move(index: number, direction: -1 | 1) {
    setEntries((previous) => {
      const position = index + direction;
      if (position < 0 || position >= previous.length) return previous;
      const next = [...previous];
      [next[index], next[position]] = [next[position], next[index]];
      return next;
    });
  }
  async function connect(extension: CardanoBrowserWallet) {
    setConnecting(true);
    setWalletFailed(false);
    setWallet(undefined);
    try {
      const api = await extension.enable(
        session.role === 'drep' ||
          session.role === 'stakeholder' ||
          session.role === 'delegator'
          ? { extensions: [{ cip: 95 }] }
          : undefined,
      );
      if ((await api.getNetworkId()) !== CONFIGURED_NETWORK_ID)
        throw new Error('wrong_network');
      setWallet(api);
      setWallets(undefined);
    } catch {
      setWalletFailed(true);
    } finally {
      setConnecting(false);
    }
  }
  const openTransaction = useOpenTransaction();
  function onSent(hash: string) {
    // The page goes away now; a refused survey comes back from here.
    saveSentSurveyDraft(hash, {
      title,
      description,
      roles,
      questions,
      end,
      sealed,
      opening,
      linked,
    });
    openTransaction({
      fees: true,
      transactions: [{ hash }],
      subject: { kind: 'survey', title, questions: questions.length },
    });
  }
  async function publish() {
    if (
      working.current ||
      !wallet ||
      !survey ||
      !canPublish ||
      !measured?.payment ||
      !figures
    )
      return;
    working.current = true;
    setBusy(true);
    setProblem(undefined);
    try {
      const built =
        reviewedBuild ?? (await buildSurvey(survey, measured.payment));
      if (
        built.owner !== figures.owner ||
        built.endEpoch !== figures.endEpoch ||
        built.submitActionInEpoch !== figures.submitActionInEpoch ||
        built.size.external !== figures.external ||
        built.size.size > built.size.max
      ) {
        setProblem('reviewChanged');
        setEstimateVersion((version) => version + 1);
        return;
      }
      if (!reviewedBuild && built.feeLovelace !== figures.feeLovelace) {
        setPrepared({ key, wallet, build: built });
        setProblem('reviewChanged');
        return;
      }
      if (built.signing === 'offline') {
        setOutcome(built);
        return;
      }
      const signed = await signVotingFees(wallet, built);
      if (
        signed.status === 'submitted' ||
        signed.status === 'confirmed' ||
        signed.status === 'pending'
      )
        onSent(built.txHash);
      else {
        if (signed.status !== 'declined' && signed.status !== 'retry') reset();
        setProblem(
          signed.status === 'offer-self-pay' ? 'failed' : signed.status,
        );
      }
    } catch (error) {
      setProblem(
        errorCode(error) === 'survey_too_large'
          ? 'reviewChanged'
          : 'buildFailed',
      );
      setEstimateVersion((version) => version + 1);
    } finally {
      setBusy(false);
      working.current = false;
    }
  }
  function reset() {
    setOutcome(undefined);
    setPrepared(undefined);
    setEstimateVersion((version) => version + 1);
  }

  if (outcome && wallet)
    return (
      <SurveyOfflineSigning
        build={outcome}
        wallet={wallet}
        credential={session.credential}
        title={t('offlineSurveyTitle')}
        note={t('offlineSurvey')}
        onSent={onSent}
        reset={reset}
      />
    );

  const funding = (
    <div className="space-y-space-2">
      {!wallet && (
        <Button
          type="button"
          variant="secondary"
          disabled={connecting}
          onClick={() => {
            setWallets(browserWallets());
            setWalletFailed(false);
          }}
        >
          {t('connectWallet')}
        </Button>
      )}
      {wallets?.length === 0 && <p role="status">{t('noWallet')}</p>}
      {wallets?.map(([id, extension]) => (
        <Button
          type="button"
          key={id}
          variant="text"
          disabled={connecting}
          onClick={() => void connect(extension)}
        >
          {extension.name}
        </Button>
      ))}
      {walletFailed && (
        <Alert kind="danger" title={t('walletFailed')}>
          {null}
        </Alert>
      )}
    </div>
  );

  return (
    <div className="space-y-space-5 mx-auto max-w-4xl">
      <div className="bg-surface-base border-border-subtle space-y-space-2 py-space-3 sticky top-0 z-10 border-b">
        <nav aria-label={t('progress')}>
          <ol className="gap-x-space-4 gap-y-space-1 flex flex-wrap">
            {steps.map((name, index) => (
              <li
                key={name}
                aria-current={index === step ? 'step' : undefined}
                className={
                  index === step ? 'font-semibold' : 'text-text-secondary'
                }
              >
                {index + 1}. {t(name)}
              </li>
            ))}
          </ol>
        </nav>
        <div
          role="status"
          className={tooLarge ? 'text-status-danger' : 'text-text-secondary'}
        >
          {figures
            ? t(tooLarge ? 'tooLarge' : 'size', {
                size: figures.size,
                max: figures.max,
              })
            : t(
                !survey
                  ? 'sizeIncomplete'
                  : !wallet
                    ? 'sizeWallet'
                    : measured?.failed
                      ? 'sizeFailed'
                      : 'measuring',
              )}
        </div>
        {figures && (
          <progress
            className="h-2 w-full"
            aria-label={t('size', { size: figures.size, max: figures.max })}
            value={Math.min(figures.size, figures.max)}
            max={figures.max}
          />
        )}
      </div>
      <form
        className="space-y-space-5"
        noValidate
        method="post"
        onSubmit={(event) => {
          event.preventDefault();
          if (!review && allowed) navigate(step + 1);
          else if (review) void publish();
        }}
      >
        <h2 tabIndex={-1} ref={heading} className="type-title-lg">
          {t(steps[step])}
        </h2>
        {step === 0 && (
          <>
            <Field
              label={t('title')}
              name="title"
              required
              value={title}
              onChange={(event) => setTitle(event.currentTarget.value)}
              description={t('pieces', {
                bytes: byteLength(title),
                pieces: Math.ceil(byteLength(title) / INLINE_LABEL_BYTES),
              })}
              error={
                byteLength(title) > MAX_TEXT_BYTES ? t('textLimit') : undefined
              }
            />
            <label className="gap-space-1 grid" htmlFor="survey-description">
              {t('description')}
            </label>
            <textarea
              name="description"
              id="survey-description"
              aria-describedby="survey-description-size"
              aria-invalid={
                byteLength(description) > MAX_TEXT_BYTES || undefined
              }
              rows={5}
              value={description}
              onChange={(event) => setDescription(event.currentTarget.value)}
              className="rounded-medium border-border-control bg-surface-raised p-space-3 w-full border"
            />
            <p id="survey-description-size">
              {t('pieces', {
                bytes: byteLength(description),
                pieces: Math.ceil(byteLength(description) / INLINE_LABEL_BYTES),
              })}{' '}
              {byteLength(description) > MAX_TEXT_BYTES && t('textLimit')}
            </p>
          </>
        )}
        {step === 1 && (
          <fieldset className="space-y-space-2">
            <legend>{t('atLeastOneRole')}</legend>
            {roleIds.map((id) => (
              <div key={id}>
                <Checkbox
                  name="roles"
                  label={roleText(surveyRoleKeys[id])}
                  checked={roles.includes(id)}
                  onCheckedChange={(checked) =>
                    setRoles((previous) =>
                      checked
                        ? [...previous, id]
                        : previous.filter((value) => value !== id),
                    )
                  }
                />
                <p className="text-text-secondary ms-space-6">
                  {t(`roleProof.${id}`)}
                </p>
              </div>
            ))}
          </fieldset>
        )}
        {step === 2 && (
          <>
            <div className="gap-space-3 flex flex-wrap items-center">
              <SelectButton
                label={t('chooseType')}
                value={String(type)}
                name="question-type"
                options={types.map((value) => ({
                  value: String(value),
                  label: t(`type.${value}`),
                }))}
                onValueChange={(value) => {
                  const match = types.find(
                    (valueType) => String(valueType) === value,
                  );
                  if (match) setType(match);
                }}
              />
              <Button
                type="button"
                variant="secondary"
                disabled={entries.length >= MAX_QUESTIONS}
                onClick={() => {
                  const id = nextId.current++;
                  setEntries((previous) => [
                    ...previous,
                    { id, question: defaultQuestion(type) },
                  ]);
                }}
              >
                {t('addQuestion')}
              </Button>
            </div>
            <p>{t(`typeHelp.${type}`)}</p>
            {!entries.length && <p>{t('atLeastOneQuestion')}</p>}
            {entries.map(({ id, question }, index) => (
              <SurveyQuestionEditor
                key={id}
                question={question}
                index={index}
                length={entries.length}
                onChange={(value) => updateQuestion(id, value)}
                onMove={(direction) => move(index, direction)}
                onRemove={() =>
                  setEntries((previous) =>
                    previous.filter((entry) => entry.id !== id),
                  )
                }
              />
            ))}
            {external && (
              <Alert kind="info" title={t('externalText')}>
                {null}
              </Alert>
            )}
          </>
        )}
        {step === 3 && (
          <>
            {linked ? (
              <p>{t('fixedClose', { epoch: close.end ?? '—' })}</p>
            ) : (
              <SurveyInteger
                label={t('endEpoch')}
                value={end ?? current + 1}
                min={current + 1}
                onChange={setEnd}
              />
            )}
            {close.closes !== undefined && (
              <p>{t('closeDate', { date: date(close.closes) })}</p>
            )}
            <RadioGroup
              label={t('visibility')}
              name="visibility"
              value={sealed ? 'sealed' : 'public'}
              options={[
                { value: 'public', label: t('public') },
                {
                  value: 'sealed',
                  label: t('sealed'),
                  description: t('sealedHelp'),
                },
              ]}
              onValueChange={(value) => setSealed(value === 'sealed')}
            />
            {sealed && (
              <Field
                type="datetime-local"
                name="reveal"
                min={
                  close.closes === undefined
                    ? undefined
                    : localMinute(close.closes)
                }
                label={t('opening')}
                value={opening}
                onChange={(event) => setOpening(event.currentTarget.value)}
              />
            )}
            {close.issue && (
              <Alert kind="danger" title={t(close.issue)}>
                {null}
              </Alert>
            )}
          </>
        )}
        {step === 4 && (
          <>
            <Checkbox
              name="linked"
              label={t('linkChoice')}
              checked={linked}
              onCheckedChange={setLinked}
            />
            {linked && (
              <Alert kind="warning" title={t('linkWarning')}>
                {close.submission !== undefined && close.end !== undefined && (
                  <p>
                    {t('linkTiming', {
                      epoch: close.submission,
                      until: date(closesAt(close.submission)),
                      end: close.end,
                    })}
                  </p>
                )}
              </Alert>
            )}
            {close.issue && (
              <Alert kind="danger" title={t(close.issue)}>
                {null}
              </Alert>
            )}
            {funding}
          </>
        )}
        {review && (
          <>
            <h3 className="type-title-md wrap-anywhere">{title}</h3>
            <p className="wrap-anywhere whitespace-pre-wrap">{description}</p>
            <p>{roles.map((id) => roleText(surveyRoleKeys[id])).join(', ')}</p>
            {close.closes !== undefined && (
              <p>
                {t('closeDate', { date: date(close.closes) })} ·{' '}
                {sealed ? t('sealed') : t('public')}
                {sealed && opening && (
                  <span className="block">
                    {t('opening')}:{' '}
                    <time dateTime={opening}>{opening.replace('T', ' ')}</time>
                  </span>
                )}
              </p>
            )}
            {linked &&
              close.submission !== undefined &&
              close.end !== undefined && (
                <p>
                  {t('linkTiming', {
                    epoch: close.submission,
                    until: date(closesAt(close.submission)),
                    end: close.end,
                  })}
                </p>
              )}
            <SurveyQuestions
              survey={{
                questions: questions.map(previewQuestion),
                content_anchor: null,
              }}
              presentation={{ status: 'unavailable' }}
            />
            <dl className="space-y-space-2">
              <div>
                <dt className="type-label">{t('owner')}</dt>
                <dd>
                  <code className="wrap-anywhere">
                    {figures?.owner ?? session.credential}
                  </code>
                  <br />
                  {t('ownerHelp')}
                </dd>
              </div>
              <div>
                <dt className="type-label">{t('externalTitle')}</dt>
                <dd>
                  {external
                    ? figures?.external
                      ? t('externalBytes', { bytes: figures.externalBytes })
                      : t('externalText')
                    : t('onChain')}
                </dd>
              </div>
              <div>
                <dt className="type-label">{t('creatorFee')}</dt>
                <dd>
                  <Money lovelace={feeLovelace || null} context="signing" />
                </dd>
              </div>
            </dl>
            <VotingFeeChoice
              creatorPays
              value={fee}
              onChange={setFee}
              disabled={busy}
            />
            {funding}
            {(measured?.failed || (figures && figures.fits && !canPublish)) && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEstimateVersion((version) => version + 1)}
              >
                {t('checkAgain')}
              </Button>
            )}
            {problem && (
              <Alert kind="danger" title={t(problem)}>
                {null}
              </Alert>
            )}
          </>
        )}
        <div className="gap-space-3 flex flex-wrap">
          {step > 0 && (
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => navigate(step - 1)}
            >
              {t('back')}
            </Button>
          )}
          <Button
            type="submit"
            disabled={review ? !canPublish : !allowed}
            pending={busy}
          >
            {t(review ? 'publish' : step === 4 ? 'review' : 'next')}
          </Button>
        </div>
      </form>
    </div>
  );
}
