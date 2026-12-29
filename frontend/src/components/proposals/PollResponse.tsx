'use client';
import { useEffect, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { OnlineButton } from '@/components/offline/OnlineOnly';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { SingleChoiceQuestion } from '@/components/surveys/SingleChoiceQuestion';
import { Money } from '@/components/formatting/Money';
import {
  PollResponseError,
  activeResponse,
  allowsResponseMutation,
  responsePublishedAt,
  type PollEligibility,
  type PollDialogState,
  type PollOperation,
  type PollSigningProgress,
} from '@/lib/pollResponse';
import { usePollResponseTranslations } from './usePollResponseTranslations';
const operationCopy = {
  new: {
    review: 'review',
    publish: 'publishButton',
    success: 'published',
    refused: 'not-published',
    refusedNotice: 'refusedNotice',
    declinedNotice: 'declinedNotice',
    closedNotice: 'closedNotice',
  },
  change: {
    review: 'changeReview',
    publish: 'changePublish',
    success: 'changePublished',
    refused: 'changeRefused',
    refusedNotice: 'changeRefusedNotice',
    declinedNotice: 'changeDeclinedNotice',
    closedNotice: 'changeClosedNotice',
  },
  withdraw: {
    review: 'withdraw',
    publish: 'withdrawConfirm',
    success: 'withdrawn',
    refused: 'withdrawRefused',
    refusedNotice: 'withdrawRefusedNotice',
    declinedNotice: 'withdrawDeclinedNotice',
    closedNotice: 'withdrawClosedNotice',
  },
} as const;
export interface PollResponseProps {
  proposal: string;
  cycle: string;
  eligibility?: PollEligibility;
  loading?: boolean;
  closed?: boolean;
  resultHref: string;
  onPublish: (choice: boolean) => Promise<void>;
  onChange?: (choice: boolean) => Promise<void>;
  onWithdraw?: () => Promise<void>;
  onGovtoolSignIn: (
    progress: (step: PollSigningProgress) => void,
    signal: AbortSignal,
  ) => Promise<void>;
  onSignIn: () => void;
  onRetry?: () => unknown;
}
export function PollResponse({
  proposal,
  cycle,
  eligibility: e,
  loading,
  closed = false,
  resultHref,
  onPublish,
  onChange,
  onWithdraw,
  onGovtoolSignIn,
  onSignIn,
  onRetry,
}: PollResponseProps) {
  const t = usePollResponseTranslations();
  const locale = useLocale();
  const [choice, setChoice] = useState('');
  const [state, setState] = useState<PollDialogState | null>(null);
  const [operation, setOperation] = useState<PollOperation>('new');
  const [changing, setChanging] = useState(false);
  const [step, setStep] = useState<PollSigningProgress>('stake');
  const [published, setPublished] = useState<boolean | null>(null);
  const [reviewedChoice, setReviewedChoice] = useState<boolean | null>(null);
  const [earlier, setEarlier] = useState<boolean | null>(null);
  const [changedAt, setChangedAt] = useState<string | null>(null);
  const [withdrawn, setWithdrawn] = useState(false);
  const [closedObserved, setClosedObserved] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [updated, setUpdated] = useState(false);
  const inFlight = useRef(false);
  const attempt = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const responseRevision = e?.response
    ? `${e.response.id}:${e.response.vote_result}:${!!e.response.withdrawn}`
    : '';
  const [observedResponse, setObservedResponse] = useState(responseRevision);
  if (observedResponse !== responseRevision) {
    setObservedResponse(responseRevision);
    const acknowledgesPublication =
      published !== null && activeResponse(e)?.vote_result === published;
    setPublished(null);
    setWithdrawn(false);
    if (!acknowledgesPublication) {
      setEarlier(null);
      setChangedAt(null);
    }
  }
  const isClosed = closed || closedObserved || e?.reason === 'poll_closed';
  const verified = !!e?.drepId && !!e.pollId && !!e.network && !isClosed;
  const own =
    withdrawn || e?.response?.withdrawn
      ? null
      : (published ?? e?.response?.vote_result);
  const hasOwn = own !== null && own !== undefined;
  const ownChoice = own ? 'yes' : 'no';
  const unchangedChoice = changing && choice === ownChoice;
  const mutable = allowsResponseMutation(e?.reason ?? null);
  const canRespond =
    !!e?.canRespond && e.reason === null && verified && !hasOwn;
  const canChange =
    !!e?.canChange && verified && hasOwn && !!onChange && mutable;
  const canWithdraw =
    !!e?.canWithdraw && verified && hasOwn && !!onWithdraw && mutable;
  const canAct = { new: canRespond, change: canChange, withdraw: canWithdraw }[
    operation
  ];
  const copy = operationCopy[operation];
  const reviewState = operation === 'withdraw' ? 'withdraw' : 'review';
  const pending = state === 'publishing' || state === 'withdrawing';
  const mutation = operation !== 'new';
  const label = (value: boolean | null | undefined) => {
    if (value === undefined || value === null) return t('unknown');
    return t(value ? 'yesShort' : 'noShort');
  };
  const date = (value: string | null | undefined) => {
    const parsed = value ? new Date(value) : null;
    return parsed && Number.isFinite(parsed.getTime())
      ? new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(parsed)
      : t('dateUnknown');
  };
  let responseLabel = choice ? label(choice === 'yes') : t('unknown');
  if (operation === 'withdraw') responseLabel = label(own);
  let displayState = state;
  if (
    state &&
    isClosed &&
    !['published', 'withdrawn', 'publishing', 'withdrawing'].includes(state)
  )
    displayState = 'closed';
  else if ((state === 'review' || state === 'withdraw') && !canAct)
    displayState = e?.reason === 'govtool_sign_in_needed' ? 'ended' : null;
  useEffect(() => () => attempt.current?.abort(), []);

  const close = () => {
    if (inFlight.current && pending) return;
    if (state === 'waiting') {
      attempt.current?.abort();
      inFlight.current = false;
      setState('declined');
    } else {
      setState(null);
      // A dismissed dialog must not be resumed by a later, unrelated sign-in.
      if (!changing) setOperation('new');
    }
  };
  const open = (
    next: PollDialogState,
    event?: React.MouseEvent<HTMLElement>,
  ) => {
    if (event) trigger.current = event.currentTarget;
    setUncertain(false);
    setUpdated(false);
    setState(next);
  };
  const send = async () => {
    if (
      inFlight.current ||
      !canAct ||
      (state !== 'review' && state !== 'withdraw') ||
      (operation !== 'withdraw' && (!choice || unchangedChoice))
    )
      return;
    inFlight.current = true;
    setState(operation === 'withdraw' ? 'withdrawing' : 'publishing');
    try {
      if (operation === 'withdraw') {
        await onWithdraw!();
        setPublished(null);
        setEarlier(null);
        setReviewedChoice(null);
        setChangedAt(null);
        setChoice('');
        setChanging(false);
        setWithdrawn(true);
        setState('withdrawn');
      } else {
        if (operation === 'change') {
          await onChange!(choice === 'yes');
          setEarlier(own ?? null);
          setChangedAt(new Date().toISOString());
        } else await onPublish(choice === 'yes');
        setPublished(choice === 'yes');
        setWithdrawn(false);
        setChanging(false);
        setState('published');
      }
    } catch (error) {
      const outcome =
        error instanceof PollResponseError ? error.outcome : 'uncertain';
      if (outcome === 'closed') setClosedObserved(true);
      if (outcome === 'changed') {
        setUpdated(true);
        setState(operation === 'withdraw' ? 'withdraw' : 'review');
      } else {
        setUncertain(outcome === 'uncertain');
        setState(outcome === 'uncertain' ? 'not-published' : outcome);
      }
    } finally {
      inFlight.current = false;
    }
  };
  const signIn = async (event?: React.MouseEvent<HTMLElement>) => {
    if (inFlight.current) return;
    if (event) trigger.current = event.currentTarget;
    const controller = new AbortController();
    attempt.current = controller;
    inFlight.current = true;
    setStep('stake');
    setState('waiting');
    try {
      await onGovtoolSignIn((next) => {
        if (!controller.signal.aborted) setStep(next);
      }, controller.signal);
      if (!controller.signal.aborted)
        setState(choice || operation === 'withdraw' ? reviewState : null);
    } catch (error) {
      if (!controller.signal.aborted)
        setState(
          error instanceof PollResponseError && error.outcome === 'ended'
            ? 'ended'
            : 'declined',
        );
    } finally {
      if (attempt.current === controller) inFlight.current = false;
    }
  };
  const identity = () => (
    <dl>
      <dt className="type-label">{t('respondingAs')}</dt>
      <dd className="font-mono wrap-anywhere">
        {e?.drepName || t('unknown')} · {e?.drepId ?? t('unknown')}
      </dd>
      <dt className="type-label">{t('power')}</dt>
      <dd>
        {e?.votingPowerAda ? (
          <Money value={e.votingPowerAda} context="signing" />
        ) : (
          t('unknown')
        )}
      </dd>
    </dl>
  );
  const summary = () => (
    <dl className="space-y-space-3 min-w-0 wrap-anywhere">
      {[
        [t('proposal'), proposal],
        [t('cycle'), cycle],
        [t('response'), responseLabel],
        [
          t('respondingAs'),
          `${e?.drepName || t('unknown')} · ${e?.drepId || t('unknown')}`,
        ],
        [t('destination'), e?.publishedTo ?? t('unknown')],
        [t('network'), e?.network ?? t('unknown')],
        ...(operation === 'change'
          ? [
              [
                t('replaces'),
                t('replacesValue', {
                  response: label(displayState === 'published' ? earlier : own),
                  date: date(responsePublishedAt(e?.response ?? null)),
                }),
              ],
            ]
          : []),
      ].map(([name, value]) => (
        <div key={name} className="gap-space-1 flex flex-col">
          <dt className="type-label text-text-secondary">{name}</dt>
          <dd className="type-body-small">{value}</dd>
        </div>
      ))}
      <div>
        <dt className="type-label text-text-secondary">{t('power')}</dt>
        <dd>
          {e?.votingPowerAda ? (
            <Money value={e.votingPowerAda} context="signing" />
          ) : (
            t('unknown')
          )}
        </dd>
      </div>
    </dl>
  );
  let standingNotice = t('openCounts');
  if (canChange && canWithdraw) standingNotice = t('openControls');
  if (isClosed) standingNotice = t('closedResponse');
  let card;
  if (loading) card = <p role="status">{t('loading')}</p>;
  else if ((changing && canChange) || canRespond)
    card = (
      <>
        {changing ? (
          <p>{t('currentChoice', { response: label(own) })}</p>
        ) : null}
        <SingleChoiceQuestion
          label={t('question')}
          name="poll-response"
          value={choice}
          onValueChange={setChoice}
          options={[
            {
              value: 'yes',
              label:
                t('yes') +
                (changing && own === true ? ` · ${t('currentResponse')}` : ''),
            },
            {
              value: 'no',
              label:
                t('no') +
                (changing && own === false ? ` · ${t('currentResponse')}` : ''),
            },
          ]}
        />
        <p>
          {t('public', {
            destination: e!.publishedTo,
            network: e!.network ?? '',
          })}
        </p>
        {identity()}
        <OnlineButton
          disabled={!choice || unchangedChoice}
          onClick={(event) => {
            setOperation(changing ? 'change' : 'new');
            open('review', event);
          }}
        >
          {t(changing ? 'changeReviewButton' : 'reviewButton')}
        </OnlineButton>
        {changing ? (
          <Button
            variant="text"
            onClick={() => {
              setChanging(false);
              setChoice('');
            }}
          >
            {t('cancel')}
          </Button>
        ) : null}
      </>
    );
  else if (hasOwn)
    card = (
      <>
        <p className="type-title-sm">
          {t('responded', { response: label(own) })}
        </p>
        <p>
          {t('respondedAs', {
            name: e?.drepName || t('unknown'),
            id: e?.drepId ?? t('unknown'),
          })}
        </p>
        <p>
          {earlier !== null
            ? t('changedOn', {
                date: date(e?.response?.updatedAt ?? changedAt),
                earlier: label(earlier),
              })
            : t('publishedAt', {
                date: date(responsePublishedAt(e?.response ?? null)),
              })}
        </p>
        <p>{standingNotice}</p>
        {!isClosed && !canChange ? <p>{t('changeUnavailable')}</p> : null}
        {!isClosed && !canWithdraw ? <p>{t('withdrawUnavailable')}</p> : null}
        {canChange ? (
          <OnlineButton
            variant="secondary"
            onClick={() => {
              setOperation('change');
              setReviewedChoice(own ?? null);
              setChanging(true);
              setChoice(ownChoice);
            }}
          >
            {t('changeButton')}
          </OnlineButton>
        ) : null}
        {canWithdraw ? (
          <OnlineButton
            variant="text"
            onClick={(event) => {
              setOperation('withdraw');
              setReviewedChoice(own ?? null);
              open('withdraw', event);
            }}
          >
            {t('withdrawButton')}
          </OnlineButton>
        ) : null}
        {e?.reason === 'govtool_sign_in_needed' && !isClosed ? (
          <OnlineButton onClick={signIn}>{t('govtoolSignIn')}</OnlineButton>
        ) : null}
        <Button href={resultHref} variant="text">
          {t(isClosed ? 'finalResult' : 'result')}
        </Button>
      </>
    );
  else
    card = (
      <>
        <p>
          {isClosed ? t('closedReadOnly') : (e?.reasonText ?? t('unavailable'))}
        </p>
        {e?.reason === 'signed_out' && !isClosed ? (
          <OnlineButton onClick={onSignIn}>{t('signIn')}</OnlineButton>
        ) : null}
        {e?.reason === 'govtool_sign_in_needed' && !isClosed ? (
          <OnlineButton onClick={signIn}>{t('govtoolSignIn')}</OnlineButton>
        ) : null}
        {(!e ||
          e.reason === 'unavailable' ||
          (e.reason === null && !canRespond && !isClosed)) &&
        onRetry ? (
          <Button onClick={onRetry} variant="secondary">
            {t('checkAgain')}
          </Button>
        ) : null}
        {isClosed ? (
          <Button href={resultHref} variant="text">
            {t('finalResult')}
          </Button>
        ) : null}
      </>
    );
  let title = displayState ? t(displayState) : t('review');
  if (displayState === 'review') title = t(copy.review);
  if (displayState === 'published') title = t(copy.success);
  if (displayState === 'not-published') title = t(copy.refused);
  let cardTitle: 'title' | 'yourResponse' | 'changeTitle' = hasOwn
    ? 'yourResponse'
    : 'title';
  if (changing && canChange) cardTitle = 'changeTitle';
  return (
    <section
      className="bg-surface-raised border-border-subtle rounded-large p-space-5 space-y-space-4 min-w-0 border"
      aria-labelledby="poll-response-title"
    >
      <h2
        ref={heading}
        tabIndex={-1}
        id="poll-response-title"
        className="type-title-sm"
      >
        {t(cardTitle)}
      </h2>
      {withdrawn ? <p role="status">{t('withdrawnCard')}</p> : null}
      <div className="type-body-small space-y-space-4 min-w-0 wrap-anywhere">
        {card}
      </div>
      <Modal
        open={!!displayState}
        title={title}
        size="wallet"
        focusTitle
        finalFocus={() =>
          trigger.current?.isConnected ? trigger.current : heading.current
        }
        dismissible={!pending}
        hideCloseButton={pending}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        actions={
          <>
            {displayState === 'review' ? (
              <>
                <OnlineButton
                  data-agent-confirm={t(copy.publish)}
                  disabled={!canAct || !choice}
                  onClick={send}
                >
                  {t(copy.publish)}
                </OnlineButton>
                <Button variant="text" onClick={close}>
                  {t('back')}
                </Button>
              </>
            ) : null}
            {displayState === 'withdraw' ? (
              <>
                <OnlineButton
                  data-agent-confirm={t('withdrawConfirm')}
                  onClick={send}
                  disabled={!canWithdraw}
                >
                  {t('withdrawConfirm')}
                </OnlineButton>
                <Button variant="text" onClick={close}>
                  {t('keepResponse')}
                </Button>
              </>
            ) : null}
            {displayState === 'waiting' ? (
              <Button variant="text" onClick={close}>
                {t('cancel')}
              </Button>
            ) : null}
            {displayState === 'published' ||
            displayState === 'closed' ||
            uncertain ? (
              <Button href={resultHref} variant="secondary" onClick={close}>
                {t(displayState === 'closed' ? 'finalResult' : 'result')}
              </Button>
            ) : null}
            {(displayState === 'not-published' && !uncertain) ||
            displayState === 'declined' ? (
              <Button onClick={() => setState(canAct ? reviewState : 'ended')}>
                {t('tryAgain')}
              </Button>
            ) : null}
            {displayState === 'ended' ? (
              <OnlineButton onClick={signIn}>{t('govtoolSignIn')}</OnlineButton>
            ) : null}
            {displayState &&
            ![
              'review',
              'withdraw',
              'waiting',
              'publishing',
              'withdrawing',
            ].includes(displayState) ? (
              <Button onClick={close} variant="text">
                {t('close')}
              </Button>
            ) : null}
          </>
        }
      >
        <div className="space-y-space-4 pb-space-2 wrap-anywhere">
          {[
            'review',
            'publishing',
            'published',
            'withdraw',
            'withdrawing',
          ].includes(displayState ?? '')
            ? summary()
            : null}
          {updated &&
          (displayState === 'review' || displayState === 'withdraw') ? (
            <p role="status">{t('reviewUpdated')}</p>
          ) : null}
          {displayState === 'review' ? (
            <>
              {operation === 'change' ? <p>{t('changeNotice')}</p> : null}
              <p>{t('notice')}</p>
            </>
          ) : null}
          {displayState === 'withdraw' ? (
            <>
              <p>{t('withdrawNotice')}</p>
              <p>{t('signedMessage')}</p>
            </>
          ) : null}
          {displayState === 'waiting' ? (
            <>
              <p>{t('waitingNotice')}</p>
              <ol className="space-y-space-3">
                <li aria-current={step === 'stake' ? 'step' : undefined}>
                  {t('stakeStep')}
                </li>
                <li aria-current={step === 'drep' ? 'step' : undefined}>
                  {t('drepStep')}
                </li>
              </ol>
            </>
          ) : null}
          {pending ? (
            <p role="status">
              {t(
                displayState === 'withdrawing'
                  ? 'withdrawingNotice'
                  : 'publishingNotice',
              )}
            </p>
          ) : null}
          {displayState === 'published' ? (
            <p>
              {operation === 'change'
                ? t('changePublishedNotice', {
                    response: responseLabel,
                    earlier: label(earlier),
                  })
                : t('publishedNotice', {
                    destination: e?.publishedTo ?? t('unknown'),
                  })}
            </p>
          ) : null}
          {displayState === 'withdrawn' ? <p>{t('withdrawnNotice')}</p> : null}
          {displayState === 'not-published' ? (
            <p role="alert">
              {uncertain
                ? t(mutation ? 'mutationUncertain' : 'uncertainNotice')
                : t(copy.refusedNotice)}
            </p>
          ) : null}
          {displayState === 'declined' ? <p>{t(copy.declinedNotice)}</p> : null}
          {displayState === 'ended' ? <p>{t('endedNotice')}</p> : null}
          {mutation &&
          !uncertain &&
          ['declined', 'not-published', 'ended'].includes(
            displayState ?? '',
          ) ? (
            <p>
              {t('earlierStands', { response: label(reviewedChoice ?? own) })}
            </p>
          ) : null}
          {displayState === 'closed' ? (
            <p>
              {t(copy.closedNotice, { response: label(reviewedChoice ?? own) })}
            </p>
          ) : null}
        </div>
      </Modal>
    </section>
  );
}
