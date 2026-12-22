'use client';

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useFormatter, useNow, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { BreadcrumbRow } from '@/components/ui/BreadcrumbRow';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { Button } from '@/components/ui/Button';
import { cx, focusRing } from '@/components/ui/classes';
import { StatePanel } from '@/components/ui/StatePanel';
import { useGovernanceSession } from '@/components/votingCenter/useVotingCenter';
import { useCopyOutcome } from '@/hooks/useCopyOutcome';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { governanceKeyHash } from '@/lib/cardano/governanceKeyHash';
import { SurveyCancellation } from './SurveyCancellation';
import { CONFIGURED_NETWORK } from '@/constants/urls';
import {
  canInterpretSurvey,
  type SurveyPageRead,
} from '@/services/requests/surveyDetail';
import { SurveyLinkedActions } from './SurveyLinkedActions';
import { SurveyAnswerAccess, useScriptDRep } from './SurveyAnswerAccess';
import { SurveyAnswerForm } from './SurveyAnswerForm';
import { surveyProgressStore } from '@/services/requests/surveyAnswerProgress';
import { SurveyAnswerReview } from './SurveyAnswerReview';
import type { SurveyAnswerDraft } from './surveyAnswerDraft';
import { SurveyResults } from './SurveyResults';
import { SurveyResponses } from './SurveyResponses';
import {
  QuestionOptions,
  QuestionRule,
  SurveyDefinition,
  SurveyQuestions,
} from './SurveyPanels';
import {
  definitionReasons,
  quicknetDate,
  roles,
  surveyStatus,
} from './surveyPresentation';

function Fact({
  label,
  className = '',
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <dt className="type-label text-text-secondary">{label}</dt>
      <dd className="mt-1 wrap-anywhere">{children}</dd>
    </div>
  );
}

const factValue = 'block text-lg';
// In the side rail the facts stack, so their dividers move from the side to the top.
const rowInRail = 'lg:col-span-1 lg:border-s-0 lg:border-t lg:ps-0 lg:pt-4';
const jumpLink = cx(
  'type-label text-action-primary py-1 underline-offset-4 hover:underline',
  focusRing,
);
const factNote = 'text-text-secondary text-sm';

// Instructions stay on the page. Only a very long description moves its rest under Read more.
export function splitDescription(description?: string | null) {
  const text = description?.trim();
  if (!text || text.length <= 800) return { intro: text || undefined };
  const lead = text.match(/^.*?(?:[.!?](?=\s)|[。！？]|\n)/u)?.[0];
  const more = lead && text.slice(lead.length).trim();
  return more ? { intro: lead.trim(), more } : { intro: text };
}

function AvailableSurvey({
  survey,
  epoch,
  presentation,
}: Extract<SurveyPageRead, { kind: 'ok' }>) {
  const t = useTranslations('surveyDetail');
  const cancelText = useTranslations('surveyCancellation');
  const linkText = useTranslations('surveyLinks');
  const format = useFormatter();
  const now = useNow();
  const relativeTime = format.relativeTime;
  const session = useGovernanceSession();
  const { copy, outcome } = useCopyOutcome();
  const state = surveyStatus(survey, epoch);
  const open = state === 'open' || state === 'sealed';
  const interpretable = canInterpretSurvey(survey);
  const questionHeading = useRef<HTMLHeadingElement>(null);
  const reviewTrigger = useRef<HTMLElement | null>(null);
  const [formKey, setFormKey] = useState<string>();
  const [review, setReview] = useState<{
    draft: SurveyAnswerDraft;
    updateChoice?: (index: number, choice: number) => void;
  }>();
  const identity =
    session.data?.role === 'delegator'
      ? { ...session.data, role: 'stakeholder' as const }
      : session.data;
  const role = identity?.role;
  const [receipt, setReceipt] = useState<{
    hash: string;
    pollUntil: number;
    indexed: boolean;
  }>();
  const markIndexed = useCallback((hash: string) => {
    setReceipt((current) =>
      current?.hash === hash ? { ...current, indexed: true } : current,
    );
  }, []);
  const queryClient = useQueryClient();
  const onAnswerConfirmed = useCallback(
    (hash: string) => {
      // The answer is on chain, so the saved progress has done its job.
      if (identity)
        void surveyProgressStore(survey, identity)
          .clear()
          .catch(() => undefined);
      setReceipt({ hash, pollUntil: Date.now() + 120_000, indexed: false });
      setReview(undefined);
      setFormKey(undefined);
      void queryClient.invalidateQueries({
        queryKey: [
          'survey-response-records',
          survey.tx_hash,
          survey.survey_index,
        ],
      });
      void queryClient.invalidateQueries({
        queryKey: ['survey-tally', survey.tx_hash, survey.survey_index],
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      queryClient,
      survey.tx_hash,
      survey.survey_index,
      survey.submission_mode,
      identity?.role,
      identity?.credential,
    ],
  );
  const surveyRole = roles.find((item) => item === role);
  const scriptDRep = useScriptDRep(session.data);
  const requiredCustom = survey.questions.some(
    (question) => question.required && question.type_tag === 0,
  );
  const eligible =
    surveyRole &&
    survey.eligible_roles?.includes(roles.indexOf(surveyRole)) &&
    !(surveyRole === 'drep' && scriptDRep);
  const identityKey =
    identity && JSON.stringify([identity.role, identity.credential]);
  // Stakeholders answer our own polls here; the voting bodies use the Voting Center.
  const stakeholderHere =
    survey.source === 'voting-center' &&
    Boolean(survey.eligible_roles?.includes(roles.indexOf('stakeholder'))) &&
    (!role || role === 'stakeholder' || role === 'keyholder');
  const answerable =
    open &&
    interpretable &&
    (survey.source === 'cip179' || stakeholderHere) &&
    !requiredCustom &&
    (survey.submission_mode === 0 || survey.submission_mode === 1);
  const editing = Boolean(
    answerable && eligible && identity?.credential && formKey === identityKey,
  );
  // Leaving the editor unmounts its answers. Discard the matching review too.
  if (formKey && !editing) {
    setFormKey(undefined);
    setReview(undefined);
  }
  const external =
    presentation.status === 'verified' ? presentation.document : undefined;
  // The read API titles a Voting Center survey by the action it serves, over
  // whatever wording its published document carries.
  const title =
    survey.content_anchor && !survey.action_ref
      ? external?.title || survey.title
      : survey.title;
  const description = survey.content_anchor
    ? external?.description || survey.description
    : survey.description;
  const date = (value: Date) =>
    format.dateTime(value, { dateStyle: 'medium', timeZone: 'UTC' });
  const close =
    survey.closes_at === null ? null : new Date(survey.closes_at * 1000);
  const closeDate = close && !Number.isNaN(close.valueOf()) ? close : null;
  const reveals = quicknetDate(survey);
  const link = survey.linked_actions.find((action) => action.valid);
  const servedRef = link ? `${link.tx_hash}#${link.index}` : survey.action_ref;
  const actionId = servedRef
    ? canonicalGovernanceActionId(servedRef)
    : undefined;
  const forVoters =
    actionId && survey.eligible_roles?.includes(roles.indexOf('drep'));
  const ref = `${survey.tx_hash}#${survey.survey_index}`;
  const sealed = survey.submission_mode === 1;
  const answerTiming = survey.drand_round
    ? t(reveals ? 'sealedUntil' : 'sealedRound', {
        date: reveals ? date(reveals) : '',
        round: format.number(survey.drand_round),
      })
    : t('status.sealed');
  const reason = definitionReasons.find(
    (reason) => reason === survey.invalid_reason,
  );
  const ending = survey.end_epoch ?? t('unknown');
  const cancel = survey.cancellation;
  const ownerKey = survey.owner?.kind === 0 ? survey.owner.hash : undefined;
  const ownsSurvey =
    session.data && ownerKey && governanceKeyHash(session.data) === ownerKey;
  const pastEnd = survey.end_epoch !== null && epoch > survey.end_epoch;
  const canCancel = open && survey.end_epoch !== null && !pastEnd;
  // Preview starts at slot zero; on mainnet the slot duration changed at Shelley.
  const cancelDate =
    cancel &&
    new Date(
      CONFIGURED_NETWORK === 'preview'
        ? Date.parse('2022-10-25T00:00:00Z') + cancel.slot * 1000
        : cancel.slot < 4492800
          ? Date.parse('2017-09-23T21:44:51Z') + cancel.slot * 20000
          : Date.parse('2020-07-29T21:44:51Z') + (cancel.slot - 4492800) * 1000,
    );
  const cancellation =
    cancel && cancelDate && !Number.isNaN(cancelDate.valueOf())
      ? t.rich('cancelledAt', {
          date: date(cancelDate),
          tx: cancel.tx_hash,
          code: (chunks) => <code>{chunks}</code>,
        })
      : t('cancelled');
  let cancellationAction: ReactNode;
  if (interpretable && state !== 'cancelled' && (canCancel || pastEnd)) {
    if (ownsSurvey && session.data && ownerKey) {
      cancellationAction = (
        <SurveyCancellation
          key={`${ref}:${session.data.role}:${session.data.credential}`}
          survey={survey}
          ownerKey={ownerKey}
          identity={session.data}
          mayCancel={canCancel}
        />
      );
    } else if (pastEnd || session.data) {
      cancellationAction = (
        <p className="mb-4">{cancelText(pastEnd ? 'closed' : 'notOwner')}</p>
      );
    }
  }
  const { intro, more } = splitDescription(description);
  const access = (() => {
    if (
      open &&
      survey.source === 'voting-center' &&
      !stakeholderHere &&
      actionId
    )
      return t('votingCenter');
    if (!answerable) return t('viewOnly');
    if (session.isPending || session.isError)
      return t(session.isPending ? 'checkingRole' : 'roleUnavailable');
    if (!identity) return t('signInToRespond');
    return eligible && identity.credential ? t('canAnswer') : t('viewOnly');
  })();
  const epochLabel =
    survey.end_epoch === null ? t('unknown') : t('endEpoch', { epoch: ending });
  return (
    <>
      <div className="mt-space-8">
        <Badge
          kind={
            open
              ? 'success'
              : state === 'invalid' || state === 'cancelled'
                ? 'danger'
                : 'neutral'
          }
        >
          {t(`status.${state}`)}
        </Badge>
      </div>
      <h1 className="type-title-xl mt-3 text-balance wrap-anywhere">
        {title || <em>{t('untitled')}</em>}
      </h1>
      {intro && (
        <p className="text-text-secondary mt-3 max-w-[72ch] wrap-anywhere whitespace-pre-wrap">
          {intro}
        </p>
      )}
      {more && (
        <div className="[&_summary]:text-action-primary [&_summary]:type-label mt-2 [&_summary]:cursor-pointer [&_summary]:py-2">
          <details className="open:w-full">
            <summary>{t('more')}</summary>
            <p className="max-w-[72ch] wrap-anywhere whitespace-pre-wrap">
              {more}
            </p>
          </details>
        </div>
      )}
      {/* Answering keeps the full page width; reading gets a side rail. */}
      <div
        data-survey-editing={editing || undefined}
        className={cx(
          'mt-5 grid min-w-0 gap-x-8 gap-y-6',
          !editing &&
            'items-start lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-y-8',
        )}
      >
        <aside
          aria-label={t('facts')}
          className={cx(
            'min-w-0 space-y-5',
            !editing && 'lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1',
          )}
        >
          <dl
            className={cx(
              'border-border-subtle bg-surface-raised rounded-medium grid grid-cols-2 gap-4 border p-4 md:grid-cols-3 md:gap-6 md:p-6',
              !editing && 'lg:grid-cols-1 lg:gap-4',
            )}
          >
            <Fact label={t('closes')}>
              <strong className={factValue}>
                {closeDate ? (
                  <time dateTime={closeDate.toISOString()}>
                    {date(closeDate)}
                  </time>
                ) : (
                  epochLabel
                )}
              </strong>
              {closeDate && (
                <p className={factNote}>
                  {epochLabel}
                  {open && closeDate > now && (
                    <> · {relativeTime(closeDate, now)}</>
                  )}
                </p>
              )}
            </Fact>
            <Fact
              label={t('who')}
              className={cx(
                'border-border-subtle border-s ps-4',
                !editing && rowInRail,
              )}
            >
              <strong className={factValue}>
                {survey.eligible_roles?.length
                  ? format.list(
                      survey.eligible_roles.map((tag) =>
                        roles[tag] ? t(`roles.${roles[tag]}`) : t('unknown'),
                      ),
                      { type: 'conjunction' },
                    )
                  : t('unknown')}
              </strong>
              <p className={factNote}>
                {t('answers')}:{' '}
                {sealed
                  ? answerTiming
                  : survey.submission_mode === 0
                    ? t('public')
                    : t('unknown')}
              </p>
            </Fact>
            <Fact
              label={t('access')}
              className={cx(
                'border-border-subtle col-span-2 border-t pt-4 md:col-span-1 md:border-s md:border-t-0 md:ps-4 md:pt-0',
                !editing && rowInRail,
              )}
            >
              <strong className={factValue}>{access}</strong>
              {surveyRole && (
                <p className={factNote}>
                  {t('yourRole', { role: t(`roles.${surveyRole}`) })}
                </p>
              )}
            </Fact>
          </dl>
          {open && (
            <div className="mb-6">
              {survey.source === 'voting-center' && !stakeholderHere ? (
                actionId ? (
                  <Button href={`/voting-center/actions/${actionId}`}>
                    {t('votingCenter')}
                  </Button>
                ) : (
                  <p>{t('missingAction')}</p>
                )
              ) : requiredCustom ? (
                <p>{t('requiredCustom')}</p>
              ) : !answerable ? null : session.isPending ||
                session.isError ? null : (
                <SurveyAnswerAccess
                  tags={
                    stakeholderHere
                      ? [roles.indexOf('stakeholder')]
                      : survey.eligible_roles
                  }
                  session={identity}
                  scriptDRep={scriptDRep}
                  onAnswer={() => {
                    if (!identityKey) return;
                    setReview(undefined);
                    setFormKey(identityKey);
                    requestAnimationFrame(() =>
                      questionHeading.current?.focus(),
                    );
                  }}
                />
              )}
              {/* Signed out, we cannot tell a DRep, who answers with their vote. */}
              {stakeholderHere && forVoters && !session.isPending && !role && (
                <div className="mt-3">
                  <Button
                    variant="text"
                    href={`/voting-center/actions/${actionId}`}
                  >
                    {t('votingCenter')}
                  </Button>
                </div>
              )}
            </div>
          )}
          <SurveyLinkedActions
            links={survey.linked_actions}
            canAnswer={
              state === 'unknown' || state === 'unsupported'
                ? null
                : open && interpretable
            }
          />
          <nav
            aria-label={t('jump')}
            className="flex flex-wrap gap-x-5 gap-y-2"
          >
            {interpretable && (
              <a className={jumpLink} href="#survey-responses">
                {t('whoAnswered')}
              </a>
            )}
            <a className={jumpLink} href="#survey-record">
              {t('record')}
            </a>
          </nav>
        </aside>
        <div
          className={cx(
            'space-y-space-8 min-w-0',
            !editing && 'lg:col-start-1 lg:row-start-1',
          )}
        >
          {ownsSurvey && cancellationAction}
          {state === 'unsupported' && (
            <Alert kind="warning" title={t('status.unsupported')}>
              {t('unsupported', { version: survey.spec_version ?? '' })}
            </Alert>
          )}
          {state === 'invalid' && (
            <Alert kind="danger" title={t('status.invalid')}>
              {t('invalid', {
                reason: t(reason ? `reason.${reason}` : 'reason.unknown'),
              })}
            </Alert>
          )}
          {state === 'cancelled' && (
            <Alert kind="warning" title={t('status.cancelled')}>
              {cancellation}
            </Alert>
          )}
          {state === 'closed' && (
            <p>
              {t(survey.final ? 'closed' : 'checkingResults', {
                epoch: ending,
              })}
            </p>
          )}
          {state === 'unknown' && <p>{t('statusUnavailable')}</p>}
          {interpretable &&
            survey.content_anchor &&
            presentation.status !== 'verified' && (
              <Alert kind="warning" title={t('presentationTitle')}>
                {t(
                  presentation.status === 'mismatch'
                    ? 'presentationMismatch'
                    : 'presentationUnavailable',
                  { uri: survey.content_anchor.url },
                )}
              </Alert>
            )}

          {editing && identity && (
            <section>
              <h2 className="sr-only" tabIndex={-1} ref={questionHeading}>
                {t('questions')}
              </h2>
              <SurveyAnswerForm
                key={formKey}
                survey={survey}
                presentation={presentation}
                identity={identity}
                onReview={(draft, updateChoice) => {
                  const focused = document.activeElement;
                  reviewTrigger.current =
                    focused instanceof HTMLElement && focused !== document.body
                      ? focused
                      : null;
                  setReview({ draft, updateChoice });
                }}
              />
              <SurveyAnswerReview
                survey={survey}
                presentation={presentation}
                draft={review?.draft}
                onChoice={(index, choice) => {
                  if (!review?.updateChoice) return;
                  review.updateChoice(index, choice);
                  setReview({
                    ...review,
                    draft: {
                      ...review.draft,
                      answers: [[1, index, choice]],
                    },
                  });
                }}
                finalFocus={() =>
                  reviewTrigger.current ?? questionHeading.current
                }
                onEdit={() => setReview(undefined)}
                onConfirmed={onAnswerConfirmed}
              />
            </section>
          )}
          <SurveyResults
            survey={{
              ...survey,
              questions: survey.questions.map((question) => {
                if (!survey.content_anchor) return question;
                const labels = external?.questions[question.question_index];
                return {
                  ...question,
                  prompt: labels?.prompt,
                  options: labels?.options,
                };
              }),
            }}
            drandRoundDate={reveals ?? undefined}
            rule={(index) => {
              const question = survey.questions.find(
                (item) => item.question_index === index,
              );
              return (
                question && (
                  <div className="flex flex-wrap items-center gap-2">
                    <QuestionRule question={question} />
                    {question.required && (
                      <Badge kind="neutral">{t('required')}</Badge>
                    )}
                  </div>
                )
              );
            }}
            options={(index) => {
              const question = survey.questions.find(
                (item) => item.question_index === index,
              );
              return (
                question && (
                  <QuestionOptions
                    survey={survey}
                    presentation={presentation}
                    question={question}
                  />
                )
              );
            }}
            questions={
              interpretable && !editing ? (
                <section>
                  <h2 className="sr-only">{t('questions')}</h2>
                  <SurveyQuestions
                    survey={survey}
                    presentation={presentation}
                  />
                </section>
              ) : undefined
            }
          />
          {interpretable && (
            <section id="survey-responses" className="scroll-mt-24 space-y-4">
              <h2 className="type-title-md">{t('whoAnswered')}</h2>
              <SurveyResponses
                // A new answer starts again from the first page with no filters, where its receipt is watched.
                key={`${ref}:${state === 'cancelled'}:${receipt?.hash}`}
                survey={survey}
                revealDate={reveals}
                cancelled={state === 'cancelled'}
                receipt={receipt}
                onIndexed={markIndexed}
              />
            </section>
          )}
          <section id="survey-record" className="scroll-mt-24 space-y-4">
            <h2 className="type-title-md">{t('record')}</h2>
            <SurveyDefinition survey={survey} presentation={presentation}>
              <div>
                <Button variant="text" onClick={() => void copy(ref)}>
                  {t('copy')}
                </Button>
                <span aria-live="polite">{outcome && t(outcome)}</span>
              </div>
              {!ownsSurvey && cancellationAction}
              {interpretable && survey.valid && (
                <div className="mb-6 [&_a]:h-auto [&_a]:min-h-10 [&_a]:max-w-full [&_a]:py-2 [&_a]:whitespace-normal">
                  <Button
                    href={`/cardano-governance-surveys/link?tx=${survey.tx_hash}&index=${survey.survey_index}`}
                    variant="text"
                  >
                    {linkText('viewKit')}
                  </Button>
                </div>
              )}
            </SurveyDefinition>
          </section>
        </div>
      </div>
    </>
  );
}

export function SurveyPage({ result }: { result: SurveyPageRead }) {
  const t = useTranslations('surveyDetail');
  const router = useRouter();
  return (
    <div className="pt-space-6 pb-space-9 mx-auto max-w-6xl min-w-0 px-4 has-data-survey-editing:max-w-5xl md:px-8">
      <BreadcrumbRow>
        <Breadcrumbs
          items={[{ label: t('home'), href: '/' }, { label: t('survey') }]}
        />
      </BreadcrumbRow>
      {result.kind === 'ok' ? (
        <AvailableSurvey
          key={`${result.survey.tx_hash}/${result.survey.survey_index}`}
          {...result}
        />
      ) : (
        <div className="mt-space-8">
          <StatePanel
            headingLevel={1}
            variant="page"
            title={t(result.kind === 'not-found' ? 'notFound' : 'unavailable')}
            actions={
              result.kind === 'unavailable'
                ? [{ children: t('retry'), onClick: () => router.refresh() }]
                : []
            }
          >
            {t(
              result.kind === 'not-found' ? 'notFoundBody' : 'unavailableBody',
            )}
          </StatePanel>
        </div>
      )}
    </div>
  );
}
