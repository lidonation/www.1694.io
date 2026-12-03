'use client';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { RadioGroup } from '@/components/ui/RadioGroup';
import { AdaAmount } from '@/components/formatting/Values';
import {
  PollResponseError,
  type PollEligibility,
  type PollDialogState,
  type PollSigningProgress,
} from '@/lib/pollResponse';
import { usePollResponseTranslations } from './usePollResponseTranslations';
export interface PollResponseProps {
  proposal: string;
  cycle: string;
  eligibility?: PollEligibility;
  loading?: boolean;
  closed?: boolean;
  resultHref: string;
  onPublish: (choice: boolean) => Promise<void>;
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
  onGovtoolSignIn,
  onSignIn,
  onRetry,
}: PollResponseProps) {
  const t = usePollResponseTranslations();
  const [choice, setChoice] = useState<string>('');
  const [state, setState] = useState<PollDialogState | null>(null);
  const [step, setStep] = useState<PollSigningProgress>('stake');
  const [published, setPublished] = useState<boolean | null>(null);
  const [closedObserved, setClosedObserved] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [updated, setUpdated] = useState(false);
  const inFlight = useRef(false);
  const attempt = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const isClosed = closed || closedObserved || e?.reason === 'poll_closed';
  const network = e?.network ?? null;
  const canRespond =
    !!e?.canRespond &&
    e.reason === null &&
    !!e.drepId &&
    !!e.pollId &&
    !!network &&
    !isClosed;
  const own = e?.response?.vote_result ?? published;
  let displayState = state;
  if (state && isClosed && !['published', 'publishing'].includes(state))
    displayState = 'closed';
  else if (state === 'review' && !canRespond)
    displayState = e?.reason === 'govtool_sign_in_needed' ? 'ended' : null;
  let responseLabel = t('unknown');
  if (choice === 'yes') responseLabel = t('yesShort');
  else if (choice === 'no') responseLabel = t('noShort');
  useEffect(() => () => attempt.current?.abort(), []);
  const close = () => {
    if (inFlight.current && state === 'publishing') return;
    if (state === 'waiting') {
      attempt.current?.abort();
      inFlight.current = false;
      setState('declined');
    } else setState(null);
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
  const publish = async () => {
    if (inFlight.current || !canRespond || !choice || state !== 'review')
      return;
    inFlight.current = true;
    setState('publishing');
    try {
      await onPublish(choice === 'yes');
      setPublished(choice === 'yes');
      setState('published');
    } catch (error) {
      const outcome =
        error instanceof PollResponseError ? error.outcome : 'uncertain';
      if (outcome === 'closed') setClosedObserved(true);
      if (outcome === 'changed') {
        setUpdated(true);
        setState('review');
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
      if (!controller.signal.aborted) setState(choice ? 'review' : null);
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
      ].map(([label, value]) => (
        <div key={label} className="gap-space-1 flex flex-col">
          <dt className="type-label text-text-secondary">{label}</dt>
          <dd className="type-body-small">{value}</dd>
        </div>
      ))}
      <div>
        <dt className="type-label text-text-secondary">{t('power')}</dt>
        <dd>
          {e?.votingPowerAda ? (
            <AdaAmount value={e.votingPowerAda} context="signing" />
          ) : (
            t('unknown')
          )}
        </dd>
      </div>
    </dl>
  );
  let card;
  if (loading) card = <p role="status">{t('loading')}</p>;
  else if (own !== null && own !== undefined)
    card = (
      <>
        <p className="type-title-sm">{own ? t('yesShort') : t('noShort')}</p>
        <p>{t(isClosed ? 'closedResponse' : 'openResponse')}</p>
        <Button href={resultHref} variant="text">
          {t(isClosed ? 'finalResult' : 'result')}
        </Button>
      </>
    );
  else if (canRespond)
    card = (
      <>
        <RadioGroup
          label={t('question')}
          name="poll-response"
          value={choice}
          onValueChange={setChoice}
          options={[
            { value: 'yes', label: t('yes') },
            { value: 'no', label: t('no') },
          ]}
        />
        <p>
          {t('public', { destination: e.publishedTo, network: network ?? '' })}
        </p>
        <dl>
          <dt className="type-label">{t('respondingAs')}</dt>
          <dd className="font-mono wrap-anywhere">
            {e.drepName || t('unknown')} · {e.drepId}
          </dd>
          <dt className="type-label">{t('power')}</dt>
          <dd>
            {e.votingPowerAda ? (
              <AdaAmount value={e.votingPowerAda} context="signing" />
            ) : (
              t('unknown')
            )}
          </dd>
        </dl>
        <Button disabled={!choice} onClick={(event) => open('review', event)}>
          {t('reviewButton')}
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
          <Button onClick={onSignIn}>{t('signIn')}</Button>
        ) : null}
        {e?.reason === 'govtool_sign_in_needed' && !isClosed ? (
          <Button onClick={signIn}>{t('govtoolSignIn')}</Button>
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
        {t(own !== null && own !== undefined ? 'yourResponse' : 'title')}
      </h2>
      <div className="type-body-small space-y-space-4 min-w-0 wrap-anywhere">
        {card}
      </div>
      <Modal
        open={!!displayState}
        title={displayState ? t(displayState) : t('review')}
        size="wallet"
        focusTitle
        finalFocus={() =>
          trigger.current?.isConnected ? trigger.current : heading.current
        }
        dismissible={displayState !== 'publishing'}
        hideCloseButton={displayState === 'publishing'}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        actions={
          <>
            {displayState === 'review' ? (
              <>
                <Button disabled={!canRespond || !choice} onClick={publish}>
                  {t('publishButton')}
                </Button>
                <Button variant="text" onClick={close}>
                  {t('back')}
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
              <Button onClick={() => setState(canRespond ? 'review' : 'ended')}>
                {t('tryAgain')}
              </Button>
            ) : null}
            {displayState === 'ended' ? (
              <Button onClick={signIn}>{t('govtoolSignIn')}</Button>
            ) : null}
            {displayState &&
            !['review', 'waiting', 'publishing'].includes(displayState) ? (
              <Button onClick={close} variant="text">
                {t('close')}
              </Button>
            ) : null}
          </>
        }
      >
        <div className="space-y-space-4 pb-space-2 wrap-anywhere">
          {displayState === 'review' ||
          displayState === 'publishing' ||
          displayState === 'published'
            ? summary()
            : null}
          {updated && displayState === 'review' ? (
            <p role="status">{t('reviewUpdated')}</p>
          ) : null}
          {displayState === 'review' ? <p>{t('notice')}</p> : null}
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
          {displayState === 'publishing' ? (
            <p role="status">{t('publishingNotice')}</p>
          ) : null}
          {displayState === 'published' ? (
            <p>
              {t('publishedNotice', {
                destination: e?.publishedTo ?? t('unknown'),
              })}
            </p>
          ) : null}
          {displayState === 'not-published' ? (
            <p role="alert">
              {t(uncertain ? 'uncertainNotice' : 'refusedNotice')}
            </p>
          ) : null}
          {displayState === 'declined' ? <p>{t('declinedNotice')}</p> : null}
          {displayState === 'ended' ? <p>{t('endedNotice')}</p> : null}
          {displayState === 'closed' ? <p>{t('closedNotice')}</p> : null}
        </div>
      </Modal>
    </section>
  );
}
